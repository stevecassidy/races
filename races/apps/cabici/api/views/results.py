"""Club-scoped race results viewset, nested under a race, plus the race-day
upload/download actions (2.6 contract: ``docs/api-contract.md``)."""

from django.http import Http404
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema
from rest_framework import filters, status
from rest_framework.decorators import action
from rest_framework.response import Response

from races.apps.cabici.api.filters import RaceResultFilter
from races.apps.cabici.api.permissions import ClubOfficialPermission
from races.apps.cabici.api.serializers import (
    RaceEntriesSerializer,
    RaceResultSerializer,
    RaceResultWriteSerializer,
    ResultUploadResponseSerializer,
    ResultUploadSerializer,
)
from races.apps.cabici.api.views.base import ClubScopedViewSet, read_responses
from races.apps.cabici.models import Race, RaceResult
from races.apps.cabici.services.results import payload_from_validated, upload_results


@read_responses(RaceResultSerializer)
class RaceResultViewSet(ClubScopedViewSet):
    """Race results, nested under the owning race: ``/clubs/<slug>/races/<id>/results/``.

    Also carries the race-day actions: ``POST .../results/upload/`` and
    ``GET .../entries/``.
    """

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

    @extend_schema(
        request=ResultUploadSerializer,
        responses={200: ResultUploadResponseSerializer},
        summary="Race-day results upload (replaces all results for the race)",
        description=(
            "Atomic, row-locked upload of the whole result set. Every upload replaces the "
            "race's results so officials can save repeatedly; new-rider creation is idempotent "
            "(matched on name + licence). See docs/api-contract.md § Race-day contract."
        ),
    )
    @action(detail=False, methods=["post"], url_path="upload")
    def upload(self, request, club_slug=None, race_pk=None):
        race = self.get_race()
        serializer = ResultUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = upload_results(race, payload_from_validated(serializer.validated_data))
        race.refresh_from_db()
        return Response(
            {
                "ridermap": result.ridermap,
                "created": result.created,
                "deleted": result.deleted,
                "results_count": race.raceresult_set.count(),
                "results_uploaded_at": race.results_uploaded_at,
                "errors": result.errors,
            },
            status=status.HTTP_200_OK,
        )

    @extend_schema(
        responses={200: RaceEntriesSerializer},
        summary="Race-day entries download",
        description=(
            "The full entry list for the race in one response (unpaginated), keyed by rider_id, "
            "with results_count / results_uploaded_at for the client's overwrite warning."
        ),
    )
    @action(detail=False, methods=["get"], url_path="entries")
    def entries(self, request, club_slug=None, race_pk=None):
        race = self.get_race()
        results = list(
            race.raceresult_set.select_related("rider", "rider__user", "rider__club").order_by(
                "grade", "place", "number"
            )
        )
        serializer = RaceEntriesSerializer(
            {
                "race_id": race.pk,
                "results_count": len(results),
                "results_uploaded_at": race.results_uploaded_at,
                "entries": results,
            }
        )
        return Response(serializer.data)
