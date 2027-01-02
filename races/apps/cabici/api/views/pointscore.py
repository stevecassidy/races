"""Club-scoped pointscore viewset with the recalculate action."""

from django.db import transaction
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema
from rest_framework import filters
from rest_framework.decorators import action
from rest_framework.response import Response

from races.apps.cabici.api.filters import PointScoreFilter
from races.apps.cabici.api.permissions import ClubOfficialPermission
from races.apps.cabici.api.serializers import PointScoreSerializer, PointScoreWriteSerializer
from races.apps.cabici.api.views.base import ClubScopedViewSet, read_responses
from races.apps.cabici.models import PointScore
from races.apps.cabici.services.pointscore import recalculate as recalculate_points


@read_responses(PointScoreSerializer)
class PointScoreViewSet(ClubScopedViewSet):
    queryset = PointScore.objects.select_related("club").prefetch_related("races").order_by("club__name", "name")
    read_serializer_class = PointScoreSerializer
    write_serializer_class = PointScoreWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = PointScoreFilter
    search_fields = ["name", "club__name"]
    ordering_fields = ["name", "club__name"]

    def scope_by_club(self, queryset, club):
        return queryset.filter(club=club)

    def perform_create(self, serializer):
        serializer.save(club=self.get_club())

    @extend_schema(
        summary="Recalculate a pointscore",
        description="Rebuild the tally table from the races attached to the pointscore.",
        responses={200: {"type": "object"}},
    )
    @action(detail=True, methods=["post"], url_path="recalculate")
    def recalculate(self, request, pk=None, **kwargs):
        pointscore = self.get_object()
        with transaction.atomic():
            recalculate_points(pointscore)
        return Response(
            {
                "status": "ok",
                "pointscore": pointscore.id,
                "name": pointscore.name,
                "tallies": pointscore.results.count(),
            }
        )
