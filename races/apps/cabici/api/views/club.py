"""Global directory viewsets: clubs (slug-addressed), club roles, race courses."""

from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets

from races.apps.cabici.api.filters import ClubFilter, ClubRoleFilter, RaceCourseFilter
from races.apps.cabici.api.pagination import StandardResultsSetPagination
from races.apps.cabici.api.permissions import ClubOfficialPermission
from races.apps.cabici.api.serializers import (
    ClubRoleSerializer,
    ClubRoleWriteSerializer,
    ClubSerializer,
    ClubWriteSerializer,
    RaceCourseSerializer,
    RaceCourseWriteSerializer,
)
from races.apps.cabici.api.views.base import ReadWriteSerializerMixin, read_responses
from races.apps.cabici.models import Club, ClubRole, RaceCourse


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
