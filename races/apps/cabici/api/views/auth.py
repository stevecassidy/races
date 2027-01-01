"""Auth views: token, logout, me, register, profile, password reset."""

from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.db import transaction
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken, TokenError
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from races.apps.cabici.api.forms import SpaPasswordResetForm
from races.apps.cabici.api.serializers import (
    AuthLogoutSerializer,
    AuthPasswordResetConfirmSerializer,
    AuthPasswordResetRequestSerializer,
    AuthProfileSerializer,
    AuthRegisterSerializer,
)
from races.apps.cabici.models import Rider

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
        # Uniform neutral 200 whether or not the email exists — a distinct
        # error would let an attacker probe which addresses have accounts.
        # `get_users()` yields nothing for an unknown email, so no mail is sent.
        form = SpaPasswordResetForm({"email": email})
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
