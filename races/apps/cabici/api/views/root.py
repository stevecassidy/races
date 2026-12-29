"""The v1 API root, advertising the public resources."""

from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.reverse import reverse


@extend_schema(description="The canonical v1 API root for public resources.", responses={200: {"type": "object"}})
@api_view(("GET",))
@permission_classes((AllowAny,))
def api_root(request, format=None):
    return Response(
        {
            "clubs": reverse("v1:club-list", request=request, format=format),
            "race_courses": reverse("v1:race-course-list", request=request, format=format),
            "riders": reverse("v1:rider-list", request=request, format=format),
            "rider_sync": reverse("v1:rider-sync", request=request, format=format),
            "pages": reverse("v1:page-list", request=request, format=format),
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
