"""Club-scoped race viewset."""

from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters

from races.apps.cabici.api.filters import RaceFilter
from races.apps.cabici.api.permissions import ClubOfficialPermission
from races.apps.cabici.api.serializers import RaceSerializer, RaceWriteSerializer
from races.apps.cabici.api.views.base import ClubScopedViewSet, read_responses
from races.apps.cabici.models import Race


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
