"""V1 views, one module per resource."""

from .auth import (
    AUTH_REQUIRED_SCHEMES,
    REFRESH_COOKIE_NAME,
    REFRESH_COOKIE_PATH,
    REFRESH_COOKIE_SAMESITE,
    AuthLogoutView,
    AuthMeView,
    AuthPasswordResetConfirmView,
    AuthPasswordResetView,
    AuthProfileView,
    AuthRegisterView,
    AuthTokenObtainView,
    AuthTokenRefreshView,
    _clear_refresh_cookie,
    _set_refresh_cookie,
)
from .base import ClubScopedViewSet, ReadWriteSerializerMixin, read_responses
from .club import ClubRoleViewSet, ClubViewSet, RaceCourseViewSet
from .content import ClubContentViewSet, ContentPageViewSet, GlobalContentPageViewSet, PostViewSet
from .me import MeResultsView, MeView
from .membership import UserRoleViewSet
from .pointscore import PointScoreViewSet
from .race import RaceViewSet
from .results import RaceResultViewSet
from .rider import RiderSyncView, RiderViewSet
from .root import api_root

__all__ = [
    "ReadWriteSerializerMixin",
    "read_responses",
    "ClubScopedViewSet",
    "api_root",
    "ClubViewSet",
    "ClubRoleViewSet",
    "RaceCourseViewSet",
    "RiderViewSet",
    "RiderSyncView",
    "RaceViewSet",
    "PointScoreViewSet",
    "RaceResultViewSet",
    "UserRoleViewSet",
    "ClubContentViewSet",
    "ContentPageViewSet",
    "PostViewSet",
    "GlobalContentPageViewSet",
    "AUTH_REQUIRED_SCHEMES",
    "REFRESH_COOKIE_NAME",
    "REFRESH_COOKIE_PATH",
    "REFRESH_COOKIE_SAMESITE",
    "_set_refresh_cookie",
    "_clear_refresh_cookie",
    "AuthTokenObtainView",
    "AuthTokenRefreshView",
    "AuthLogoutView",
    "AuthMeView",
    "AuthRegisterView",
    "AuthProfileView",
    "AuthPasswordResetView",
    "AuthPasswordResetConfirmView",
    "MeView",
    "MeResultsView",
]
