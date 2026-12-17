"""Club-scoped v1 resource layer with schema-first endpoints."""

from django.conf import settings
from django.contrib.auth.forms import PasswordResetForm
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.db import transaction
from django.http import Http404
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import filters, serializers, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import SAFE_METHODS, AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.reverse import reverse
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken, TokenError
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from races.apps.cabici.api.filters import (
    ClubFilter,
    ClubRoleFilter,
    PointScoreFilter,
    RaceCourseFilter,
    RaceFilter,
    RaceResultFilter,
    RiderFilter,
    UserRoleFilter,
)
from races.apps.cabici.api.pagination import StandardResultsSetPagination
from races.apps.cabici.api.permissions import ClubOfficialPermission
from races.apps.cabici.api.serializers import (
    AuthLogoutSerializer,
    AuthPasswordResetConfirmSerializer,
    AuthPasswordResetRequestSerializer,
    AuthProfileSerializer,
    AuthRegisterSerializer,
    ClubRoleSerializer,
    ClubRoleWriteSerializer,
    ClubSerializer,
    ClubWriteSerializer,
    PointScoreSerializer,
    PointScoreWriteSerializer,
    RaceCourseSerializer,
    RaceCourseWriteSerializer,
    RaceResultSerializer,
    RaceResultWriteSerializer,
    RaceSerializer,
    RaceWriteSerializer,
    RiderSerializer,
    RiderWriteSerializer,
    UserRoleSerializer,
    UserRoleWriteSerializer,
)
from races.apps.cabici.models import Club, ClubRole, PointScore, Race, RaceCourse, RaceResult, Rider, UserRole
from races.apps.cabici.services.pointscore import recalculate as recalculate_points

AUTH_REQUIRED_SCHEMES = ["jwtAuth", "tokenAuth", "cookieAuth"]
REFRESH_COOKIE_NAME = "api_refresh_token"
REFRESH_COOKIE_PATH = "/api/v1/auth/"
REFRESH_COOKIE_SAMESITE = "Strict"


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE_NAME,
        refresh_token,
        httponly=True,
        secure=not settings.DEBUG,
        samesite=REFRESH_COOKIE_SAMESITE,
        path=REFRESH_COOKIE_PATH,
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(REFRESH_COOKIE_NAME, path=REFRESH_COOKIE_PATH, samesite=REFRESH_COOKIE_SAMESITE)


class AuthTokenObtainView(TokenObtainPairView):
    permission_classes = [AllowAny]  # type: ignore[assignment]

    @extend_schema(auth=[], summary="Obtain JWT access and refresh tokens")
    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        if response.status_code == status.HTTP_200_OK and "refresh" in response.data:
            refresh_token = response.data.pop("refresh")
            _set_refresh_cookie(response, refresh_token)
            get_token(request)
        return response


@method_decorator(csrf_protect, name="dispatch")
class AuthTokenRefreshView(TokenRefreshView):
    permission_classes = [AllowAny]  # type: ignore[assignment]

    @extend_schema(auth=[], summary="Refresh JWT access token")
    def post(self, request, *args, **kwargs):
        payload = request.data.copy()
        if not payload.get("refresh"):
            cookie_token = request.COOKIES.get(REFRESH_COOKIE_NAME)
            if cookie_token:
                payload["refresh"] = cookie_token
        if not payload.get("refresh"):
            raise serializers.ValidationError({"refresh": "Refresh token is required."})

        serializer = self.get_serializer(data=payload)
        serializer.is_valid(raise_exception=True)

        response = Response(serializer.validated_data, status=status.HTTP_200_OK)
        rotated_refresh = serializer.validated_data.pop("refresh", None)
        if rotated_refresh:
            _set_refresh_cookie(response, rotated_refresh)
        get_token(request)
        return response


@method_decorator(csrf_protect, name="dispatch")
class AuthLogoutView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        summary="Logout and blacklist refresh token",
        auth=AUTH_REQUIRED_SCHEMES,
        request=AuthLogoutSerializer,
        responses={200: {"type": "object"}},
    )
    def post(self, request):
        serializer = AuthLogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        refresh_token = serializer.validated_data.get("refresh") or request.COOKIES.get(REFRESH_COOKIE_NAME)
        if not refresh_token:
            raise serializers.ValidationError({"refresh": "Refresh token is required."})

        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
        except TokenError as exc:
            raise serializers.ValidationError({"refresh": "Invalid or expired refresh token."}) from exc

        response = Response({"detail": "Logout successful."}, status=status.HTTP_200_OK)
        _clear_refresh_cookie(response)
        return response


@extend_schema(description="The canonical v1 API root for public resources.", responses={200: {"type": "object"}})
@api_view(("GET",))
@permission_classes((AllowAny,))
def api_root(request, format=None):
    return Response(
        {
            "clubs": reverse("v1:club-list", request=request, format=format),
            "race_courses": reverse("v1:race-course-list", request=request, format=format),
            "riders": reverse("v1:rider-list", request=request, format=format),
            "club_roles": reverse("v1:club-role-list", request=request, format=format),
            "auth_token": reverse("v1:auth-token-obtain", request=request, format=format),
            "auth_refresh": reverse("v1:auth-token-refresh", request=request, format=format),
            "auth_logout": reverse("v1:auth-logout", request=request, format=format),
            "auth_me": reverse("v1:auth-me", request=request, format=format),
            "auth_register": reverse("v1:auth-register", request=request, format=format),
            "auth_profile": reverse("v1:auth-profile", request=request, format=format),
            "auth_password_reset": reverse("v1:auth-password-reset", request=request, format=format),
            "auth_password_reset_confirm": reverse("v1:auth-password-reset-confirm", request=request, format=format),
            "schema": reverse("v1:schema", request=request, format=format),
            "documentation": reverse("v1:swagger-ui", request=request, format=format),
        }
    )


class ReadWriteSerializerMixin:
    """Serve reads and writes with separate serializer shapes.

    GETs use ``read_serializer_class``; every write is validated by
    ``write_serializer_class`` and the saved object is re-serialized with the
    read shape, so a create/update response matches what a subsequent GET
    returns.
    """

    read_serializer_class: type[serializers.Serializer]
    write_serializer_class: type[serializers.Serializer]

    def get_serializer_class(self):
        if self.request.method in SAFE_METHODS:
            return self.read_serializer_class
        return self.write_serializer_class

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        read = self.read_serializer_class(serializer.instance, context=self.get_serializer_context())
        headers = self.get_success_headers(read.data)
        return Response(read.data, status=status.HTTP_201_CREATED, headers=headers)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        read = self.read_serializer_class(serializer.instance, context=self.get_serializer_context())
        return Response(read.data)


def read_responses(read_serializer_class):
    """Document create/update responses in the read serializer shape.

    The mixin re-serializes write results with the read serializer, which the
    generator cannot infer from ``get_serializer_class`` alone.
    """

    return extend_schema_view(
        create=extend_schema(responses={201: read_serializer_class}),
        update=extend_schema(responses={200: read_serializer_class}),
        partial_update=extend_schema(responses={200: read_serializer_class}),
    )


@read_responses(ClubSerializer)
class ClubViewSet(ReadWriteSerializerMixin, viewsets.ModelViewSet):
    """The club directory: a global resource, addressed by slug."""

    queryset = Club.objects.order_by("name")
    read_serializer_class = ClubSerializer
    write_serializer_class = ClubWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    pagination_class = StandardResultsSetPagination
    lookup_field = "slug"
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = ClubFilter
    search_fields = ["name", "slug", "contact"]
    ordering_fields = ["name", "slug"]


class ClubScopedViewSet(ReadWriteSerializerMixin, viewsets.ModelViewSet):
    """A collection nested under a club prefix: ``/clubs/<slug>/<resource>/``.

    The URL club is the tenant boundary: every queryset is scoped to it, so an
    object id belonging to another club resolves to 404 rather than to
    cross-club data, and creates take their owning club from the URL, never
    from the payload.
    """

    club_slug_url_kwarg = "club_slug"
    pagination_class = StandardResultsSetPagination

    def get_club(self) -> Club:
        slug = self.kwargs.get(self.club_slug_url_kwarg)
        club = Club.objects.filter(slug=slug).first()
        if club is None:
            raise Http404(f"Unknown club: {slug}")
        return club

    def get_queryset(self):
        return self.scope_by_club(super().get_queryset(), self.get_club())

    def get_serializer(self, *args, **kwargs):
        """Inject the URL owner into write payloads before validation.

        DRF derives ``UniqueTogetherValidator``s from the model's unique
        constraints (``race``+``rider``, ``user``+``club``+``role``), so the
        owner must be present in the validated data. The URL supplies it;
        ``enforce_url_scope`` still reads the raw payload, so a submitted
        owner that disagrees with the URL remains a 400.
        """

        if kwargs.get("data") is not None:
            data = kwargs["data"].copy()
            self.inject_url_owner(data)
            kwargs["data"] = data
        return super().get_serializer(*args, **kwargs)

    def inject_url_owner(self, data) -> None:
        """Default: no owner to inject; the URL club is applied on save."""

    def scope_by_club(self, queryset, club):
        raise NotImplementedError

    def enforce_url_scope(self, request, field: str, expected_pk) -> None:
        """Reject a write payload that targets an owner outside the URL scope."""

        submitted = request.data.get(field)
        if submitted is not None and str(submitted) != str(expected_pk):
            raise serializers.ValidationError({field: "Must match the collection URL."})


@read_responses(RiderSerializer)
class RiderViewSet(ReadWriteSerializerMixin, viewsets.ModelViewSet):
    queryset = Rider.objects.select_related("user", "club").order_by("user__last_name", "user__first_name")
    read_serializer_class = RiderSerializer
    write_serializer_class = RiderWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    pagination_class = StandardResultsSetPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = RiderFilter
    search_fields = ["user__first_name", "user__last_name", "user__email", "licenceno"]
    ordering_fields = ["user__last_name", "user__first_name", "club__name", "licenceno"]


@read_responses(RaceSerializer)
class RaceViewSet(ClubScopedViewSet):
    queryset = Race.objects.select_related("club", "location").order_by("date", "signontime")
    read_serializer_class = RaceSerializer
    write_serializer_class = RaceWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = RaceFilter
    search_fields = ["title", "description", "club__name"]
    ordering_fields = ["date", "signontime", "title", "club__name"]

    def scope_by_club(self, queryset, club):
        return queryset.filter(club=club)

    def perform_create(self, serializer):
        serializer.save(club=self.get_club())


@read_responses(PointScoreSerializer)
class PointScoreViewSet(ClubScopedViewSet):
    queryset = PointScore.objects.select_related("club").prefetch_related("races").order_by("club__name", "name")
    read_serializer_class = PointScoreSerializer
    write_serializer_class = PointScoreWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = PointScoreFilter
    search_fields = ["name", "club__name"]
    ordering_fields = ["name", "club__name"]

    def scope_by_club(self, queryset, club):
        return queryset.filter(club=club)

    def perform_create(self, serializer):
        serializer.save(club=self.get_club())

    @extend_schema(
        summary="Recalculate a pointscore",
        description="Rebuild the tally table from the races attached to the pointscore.",
        responses={200: {"type": "object"}},
    )
    @action(detail=True, methods=["post"], url_path="recalculate")
    def recalculate(self, request, pk=None, **kwargs):
        pointscore = self.get_object()
        with transaction.atomic():
            recalculate_points(pointscore)
        return Response(
            {
                "status": "ok",
                "pointscore": pointscore.id,
                "name": pointscore.name,
                "tallies": pointscore.results.count(),
            }
        )


@read_responses(RaceCourseSerializer)
class RaceCourseViewSet(ReadWriteSerializerMixin, viewsets.ModelViewSet):
    queryset = RaceCourse.objects.order_by("name")
    read_serializer_class = RaceCourseSerializer
    write_serializer_class = RaceCourseWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    pagination_class = StandardResultsSetPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = RaceCourseFilter
    search_fields = ["name", "shortname"]
    ordering_fields = ["name", "shortname"]


@read_responses(RaceResultSerializer)
class RaceResultViewSet(ClubScopedViewSet):
    """Race results, nested under the owning race: ``/clubs/<slug>/races/<id>/results/``."""

    queryset = RaceResult.objects.select_related("race", "rider", "rider__user").order_by(
        "race_id", "grade", "place", "number"
    )
    read_serializer_class = RaceResultSerializer
    write_serializer_class = RaceResultWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = RaceResultFilter
    search_fields = ["rider__user__first_name", "rider__user__last_name", "grade", "usual_grade"]
    ordering_fields = ["race_id", "grade", "place", "number"]
    race_url_kwarg = "race_pk"

    def get_race(self) -> Race:
        race = self.get_club().races.filter(pk=self.kwargs.get(self.race_url_kwarg)).first()
        if race is None:
            raise Http404("Unknown race for this club.")
        return race

    def scope_by_club(self, queryset, club):
        return queryset.filter(race=self.get_race())

    def inject_url_owner(self, data) -> None:
        data["race"] = self.get_race().pk

    def perform_create(self, serializer):
        race = self.get_race()
        self.enforce_url_scope(self.request, "race", race.pk)
        serializer.save(race=race)

    def perform_update(self, serializer):
        self.enforce_url_scope(self.request, "race", self.get_race().pk)
        serializer.save()


@read_responses(ClubRoleSerializer)
class ClubRoleViewSet(ReadWriteSerializerMixin, viewsets.ModelViewSet):
    queryset = ClubRole.objects.order_by("name")
    read_serializer_class = ClubRoleSerializer
    write_serializer_class = ClubRoleWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    pagination_class = StandardResultsSetPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = ClubRoleFilter
    search_fields = ["name"]
    ordering_fields = ["name"]


@read_responses(UserRoleSerializer)
class UserRoleViewSet(ClubScopedViewSet):
    queryset = UserRole.objects.select_related("user", "club", "role").order_by(
        "club__name", "role__name", "user__username"
    )
    read_serializer_class = UserRoleSerializer
    write_serializer_class = UserRoleWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = UserRoleFilter
    search_fields = ["user__username", "user__first_name", "user__last_name", "club__name", "role__name"]
    ordering_fields = ["club__name", "role__name", "user__username"]

    def scope_by_club(self, queryset, club):
        return queryset.filter(club=club)

    def inject_url_owner(self, data) -> None:
        data["club"] = self.get_club().pk

    def perform_create(self, serializer):
        club = self.get_club()
        self.enforce_url_scope(self.request, "club", club.pk)
        serializer.save(club=club)

    def perform_update(self, serializer):
        self.enforce_url_scope(self.request, "club", self.get_club().pk)
        serializer.save()


class AuthMeView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        summary="Get current authenticated user", auth=AUTH_REQUIRED_SCHEMES, responses={200: {"type": "object"}}
    )
    def get(self, request):
        rider = Rider.objects.select_related("club").filter(user=request.user).first()
        return Response(
            {
                "id": request.user.id,
                "username": request.user.username,
                "email": request.user.email,
                "first_name": request.user.first_name,
                "last_name": request.user.last_name,
                "rider_id": rider.id if rider else None,
                "club_id": rider.club_id if rider else None,
                "official": bool(rider and rider.official),
            }
        )


class AuthRegisterView(APIView):
    permission_classes = (AllowAny,)

    @extend_schema(
        summary="Register user", auth=[], request=AuthRegisterSerializer, responses={201: {"type": "object"}}
    )
    @transaction.atomic
    def post(self, request):
        serializer = AuthRegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        rider = Rider.objects.filter(user=user).first()
        return Response(
            {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "first_name": user.first_name,
                "last_name": user.last_name,
                "rider_id": rider.id if rider else None,
            },
            status=status.HTTP_201_CREATED,
        )


class AuthProfileView(APIView):
    permission_classes = (IsAuthenticated,)

    @staticmethod
    def _profile_payload(user: User) -> dict:
        rider = Rider.objects.select_related("club").filter(user=user).first()
        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "rider_id": rider.id if rider else None,
            "club_id": rider.club_id if rider else None,
            "official": bool(rider and rider.official),
        }

    @extend_schema(
        summary="Get authenticated profile", auth=AUTH_REQUIRED_SCHEMES, responses={200: AuthProfileSerializer}
    )
    def get(self, request):
        return Response(self._profile_payload(request.user))

    @extend_schema(
        summary="Update authenticated profile",
        auth=AUTH_REQUIRED_SCHEMES,
        request=AuthProfileSerializer,
        responses={200: AuthProfileSerializer},
    )
    def patch(self, request):
        serializer = AuthProfileSerializer(data=request.data, context={"user": request.user}, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.update(request.user, serializer.validated_data)
        return Response(self._profile_payload(request.user))


class AuthPasswordResetView(APIView):
    permission_classes = (AllowAny,)

    @extend_schema(
        summary="Request password reset",
        auth=[],
        request=AuthPasswordResetRequestSerializer,
        responses={200: {"type": "object"}},
    )
    def post(self, request):
        serializer = AuthPasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        form = PasswordResetForm({"email": email})
        if form.is_valid():
            form.save(request=request, use_https=request.is_secure())
        return Response({"detail": "If this email exists, a reset email has been sent."})


class AuthPasswordResetConfirmView(APIView):
    permission_classes = (AllowAny,)

    @extend_schema(
        summary="Confirm password reset",
        auth=[],
        request=AuthPasswordResetConfirmSerializer,
        responses={200: {"type": "object"}},
    )
    def post(self, request):
        serializer = AuthPasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.context["reset_user"]
        token = serializer.validated_data["token"]
        if not default_token_generator.check_token(user, token):
            raise serializers.ValidationError({"token": "Invalid or expired reset token."})
        user.set_password(serializer.validated_data["new_password"])
        user.save()
        return Response({"detail": "Password reset successful."})
