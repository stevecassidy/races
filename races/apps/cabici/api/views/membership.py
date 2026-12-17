"""Club-scoped user role (membership) viewset."""

from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters

from races.apps.cabici.api.filters import UserRoleFilter
from races.apps.cabici.api.permissions import ClubOfficialPermission
from races.apps.cabici.api.serializers import UserRoleSerializer, UserRoleWriteSerializer
from races.apps.cabici.api.views.base import ClubScopedViewSet, read_responses
from races.apps.cabici.models import UserRole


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
