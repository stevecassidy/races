"""URLs for the contract-first v1 API.

Club-owned collections are nested under the owning club (``/clubs/<slug>/...``)
so the tenant boundary is structural, not a filter parameter. Global
catalogues (clubs, racecourses, club roles, riders) and site-wide content
pages keep flat routes. The OpenAPI
schema documents the full shape; see ``docs/api-contract.md``.
"""

from django.urls import path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from races.apps.cabici.api.views import (
    AuthLogoutView,
    AuthMeView,
    AuthPasswordResetConfirmView,
    AuthPasswordResetView,
    AuthProfileView,
    AuthRegisterView,
    AuthTokenObtainView,
    AuthTokenRefreshView,
    ClubRoleViewSet,
    ClubViewSet,
    ContentPageViewSet,
    GlobalContentPageViewSet,
    MeResultsView,
    MeView,
    PointScoreViewSet,
    PostViewSet,
    RaceCourseViewSet,
    RaceResultViewSet,
    RaceViewSet,
    RiderSyncView,
    RiderViewSet,
    UserRoleViewSet,
    api_root,
)

app_name = "v1"

urlpatterns = [
    path("", api_root, name="api-v1-root"),
    path("schema/", SpectacularAPIView.as_view(urlconf="races.apps.cabici.api.urls"), name="schema"),
    path("docs/", SpectacularSwaggerView.as_view(url_name="v1:schema"), name="swagger-ui"),
    path("auth/token/", AuthTokenObtainView.as_view(), name="auth-token-obtain"),
    path("auth/token/refresh/", AuthTokenRefreshView.as_view(), name="auth-token-refresh"),
    path("auth/logout/", AuthLogoutView.as_view(), name="auth-logout"),
    path("auth/me/", AuthMeView.as_view(), name="auth-me"),
    path("auth/register/", AuthRegisterView.as_view(), name="auth-register"),
    path("auth/profile/", AuthProfileView.as_view(), name="auth-profile"),
    path("auth/password-reset/", AuthPasswordResetView.as_view(), name="auth-password-reset"),
    path("auth/password-reset/confirm/", AuthPasswordResetConfirmView.as_view(), name="auth-password-reset-confirm"),
    # member portal (contract 2.2): user-scoped, not club-prefixed
    path("me/", MeView.as_view(), name="me"),
    path("me/results/", MeResultsView.as_view(), name="me-results"),
    # global directory and catalogues
    path("clubs/", ClubViewSet.as_view({"get": "list", "post": "create"}), name="club-list"),
    path(
        "clubs/<str:slug>/",
        ClubViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="club-detail",
    ),
    path("racecourses/", RaceCourseViewSet.as_view({"get": "list", "post": "create"}), name="race-course-list"),
    path("riders/", RiderViewSet.as_view({"get": "list", "post": "create"}), name="rider-list"),
    path("riders/sync/", RiderSyncView.as_view(), name="rider-sync"),
    path(
        "riders/<int:pk>/",
        RiderViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="rider-detail",
    ),
    path(
        "racecourses/<int:pk>/",
        RaceCourseViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="race-course-detail",
    ),
    path("club-roles/", ClubRoleViewSet.as_view({"get": "list", "post": "create"}), name="club-role-list"),
    path(
        "club-roles/<int:pk>/",
        ClubRoleViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="club-role-detail",
    ),
    path("pages/", GlobalContentPageViewSet.as_view({"get": "list", "post": "create"}), name="page-list"),
    path(
        "pages/<slug:slug>/",
        GlobalContentPageViewSet.as_view(
            {"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}
        ),
        name="page-detail",
    ),
    # club-scoped collections
    path("clubs/<str:club_slug>/races/", RaceViewSet.as_view({"get": "list", "post": "create"}), name="race-list"),
    path(
        "clubs/<str:club_slug>/races/<int:pk>/",
        RaceViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="race-detail",
    ),
    path(
        "clubs/<str:club_slug>/races/<int:race_pk>/results/",
        RaceResultViewSet.as_view({"get": "list", "post": "create"}),
        name="race-result-list",
    ),
    # race-day operations (2.6 contract)
    path(
        "clubs/<str:club_slug>/races/<int:race_pk>/results/upload/",
        RaceResultViewSet.as_view({"post": "upload"}),
        name="race-result-upload",
    ),
    path(
        "clubs/<str:club_slug>/races/<int:race_pk>/entries/",
        RaceResultViewSet.as_view({"get": "entries"}),
        name="race-entries",
    ),
    path(
        "clubs/<str:club_slug>/races/<int:race_pk>/results/<int:pk>/",
        RaceResultViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="race-result-detail",
    ),
    path(
        "clubs/<str:club_slug>/pointscores/",
        PointScoreViewSet.as_view({"get": "list", "post": "create"}),
        name="pointscore-list",
    ),
    path(
        "clubs/<str:club_slug>/pointscores/<int:pk>/",
        PointScoreViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="pointscore-detail",
    ),
    path(
        "clubs/<str:club_slug>/pointscores/<int:pk>/recalculate/",
        PointScoreViewSet.as_view({"post": "recalculate"}),
        name="pointscore-recalculate",
    ),
    path(
        "clubs/<str:club_slug>/user-roles/",
        UserRoleViewSet.as_view({"get": "list", "post": "create"}),
        name="user-role-list",
    ),
    path(
        "clubs/<str:club_slug>/user-roles/<int:pk>/",
        UserRoleViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="user-role-detail",
    ),
    path(
        "clubs/<str:club_slug>/pages/",
        ContentPageViewSet.as_view({"get": "list", "post": "create"}),
        name="club-page-list",
    ),
    path(
        "clubs/<str:club_slug>/pages/<slug:slug>/",
        ContentPageViewSet.as_view(
            {"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}
        ),
        name="club-page-detail",
    ),
    path("clubs/<str:club_slug>/posts/", PostViewSet.as_view({"get": "list", "post": "create"}), name="post-list"),
    path(
        "clubs/<str:club_slug>/posts/<slug:slug>/",
        PostViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="post-detail",
    ),
]
