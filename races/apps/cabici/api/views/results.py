"""Club-scoped race results viewset, nested under a race."""

from django.http import Http404
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters

from races.apps.cabici.api.filters import RaceResultFilter
from races.apps.cabici.api.permissions import ClubOfficialPermission
from races.apps.cabici.api.serializers import RaceResultSerializer, RaceResultWriteSerializer
from races.apps.cabici.api.views.base import ClubScopedViewSet, read_responses
from races.apps.cabici.models import Race, RaceResult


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
