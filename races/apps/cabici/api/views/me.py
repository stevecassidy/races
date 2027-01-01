"""Member portal views: ``/api/v1/me/`` and ``/api/v1/me/results/`` (contract 2.2).

User-scoped rather than club-prefixed: the member is always the authenticated
user, never a client-supplied id. ``/me/`` shares the profile payload with
``/auth/me/`` so the two bootstrap/profile contracts cannot drift apart.
"""

from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from races.apps.cabici.api.pagination import StandardResultsSetPagination
from races.apps.cabici.api.serializers import AuthProfileSerializer, MemberResultSerializer, profile_payload
from races.apps.cabici.api.views.auth import AUTH_REQUIRED_SCHEMES
from races.apps.cabici.models import RaceResult, Rider


class MeView(APIView):
    """``GET/PATCH /api/v1/me/`` — the authenticated member's own profile."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        summary="Get the authenticated member's profile",
        auth=AUTH_REQUIRED_SCHEMES,
        responses={200: AuthProfileSerializer},
    )
    def get(self, request):
        return Response(profile_payload(request.user))

    @extend_schema(
        summary="Update the authenticated member's profile",
        auth=AUTH_REQUIRED_SCHEMES,
        request=AuthProfileSerializer,
        responses={200: AuthProfileSerializer},
    )
    def patch(self, request):
        serializer = AuthProfileSerializer(data=request.data, context={"user": request.user}, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.update(request.user, serializer.validated_data)
        return Response(profile_payload(request.user))


class MeResultsView(generics.ListAPIView):
    """``GET /api/v1/me/results/`` — the authenticated member's race results.

    Always scoped to the request user's Rider; a user without a Rider gets an
    empty list, not a 500. Paginated like every other v1 list.
    """

    permission_classes = (IsAuthenticated,)
    serializer_class = MemberResultSerializer
    pagination_class = StandardResultsSetPagination

    @extend_schema(
        summary="List the authenticated member's race results",
        auth=AUTH_REQUIRED_SCHEMES,
        responses={200: MemberResultSerializer},
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        rider = Rider.objects.filter(user=self.request.user).first()
        if rider is None:
            return RaceResult.objects.none()
        return (
            RaceResult.objects.filter(rider=rider)
            .select_related("race", "race__club", "rider")
            .order_by("-race__date", "race__title", "place")
        )
