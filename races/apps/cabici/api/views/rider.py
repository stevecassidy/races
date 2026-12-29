"""The global rider viewset, plus the race-day sync feed (2.6 contract)."""

import base64
import binascii
import datetime

from django.db.models import Q
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import filters, status, viewsets
from rest_framework.exceptions import ParseError
from rest_framework.response import Response
from rest_framework.views import APIView

from races.apps.cabici.api.filters import RiderFilter
from races.apps.cabici.api.pagination import StandardResultsSetPagination
from races.apps.cabici.api.permissions import AnyClubOfficialPermission, ClubOfficialPermission
from races.apps.cabici.api.serializers import (
    RiderSerializer,
    RiderSyncPageSerializer,
    RiderWriteSerializer,
)
from races.apps.cabici.api.views.base import ReadWriteSerializerMixin, read_responses
from races.apps.cabici.models import Rider, RiderTombstone

# tombstones are retained for 400 days; an older delta watermark is a 410 and
# the client must do a full load (2.6 contract)
TOMBSTONE_RETENTION = datetime.timedelta(days=400)

SYNC_PAGE_SIZE = 200
SYNC_MAX_PAGE_SIZE = 1000


@read_responses(RiderSerializer)
class RiderViewSet(ReadWriteSerializerMixin, viewsets.ModelViewSet):
    queryset = Rider.objects.select_related("user", "club").order_by("user__last_name", "user__first_name")
    read_serializer_class = RiderSerializer
    write_serializer_class = RiderWriteSerializer
    permission_classes = (ClubOfficialPermission,)
    pagination_class = StandardResultsSetPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = RiderFilter
    search_fields = ["user__first_name", "user__last_name", "user__email", "licenceno"]
    ordering_fields = ["user__last_name", "user__first_name", "club__name", "licenceno"]


def _encode_cursor(updated: datetime.datetime, rider_id: int) -> str:
    raw = f"{updated.isoformat()}|{rider_id}".encode()
    return base64.urlsafe_b64encode(raw).decode()


def _decode_cursor(cursor: str) -> tuple[datetime.datetime, int]:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode()).decode()
        updated_raw, _, rider_id = raw.partition("|")
        updated = datetime.datetime.fromisoformat(updated_raw)
        if updated.tzinfo is None:
            raise ValueError("naive cursor")
        return updated, int(rider_id)
    except (binascii.Error, ValueError, UnicodeDecodeError) as exc:
        raise ParseError("Bad cursor") from exc


def _parse_updated_after(value: str) -> datetime.datetime:
    try:
        parsed = datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ParseError("updated_after must be an ISO 8601 timestamp with a timezone") from exc
    if parsed.tzinfo is None:
        raise ParseError("updated_after must be an ISO 8601 timestamp with a timezone")
    return parsed


class RiderSyncView(APIView):
    """``GET /api/v1/riders/sync/`` — the race-day rider cache feed (2.6).

    Club officials only. Cursor-paginated by ``(updated, id)`` so a rider
    edited mid-sync cannot shift the pages; the client stores the first page's
    ``server_time`` and sends it back as ``updated_after``. Delta responses list
    tombstones (deleted/merged riders) on their first page.
    """

    permission_classes = (AnyClubOfficialPermission,)

    @extend_schema(
        parameters=[
            OpenApiParameter("updated_after", description="ISO 8601 timestamp; delta since this time"),
            OpenApiParameter("cursor", description="Cursor from a previous page's `next`"),
            OpenApiParameter("page_size", description=f"Page size, default {SYNC_PAGE_SIZE}, max {SYNC_MAX_PAGE_SIZE}"),
        ],
        responses={200: RiderSyncPageSerializer, 410: None},
        summary="Race-day rider sync feed (full load or delta)",
        description=(
            "Cursor-paginated by (updated, id). A full load replaces the client cache; "
            "a delta (`updated_after`) returns changed riders plus tombstones for deleted "
            "riders (`replaced_by` set after a merge). `410` when the watermark is older "
            "than tombstone retention — do a full load. See docs/api-contract.md § Race-day contract."
        ),
    )
    def get(self, request):
        server_time = timezone.now()

        updated_after_raw = request.query_params.get("updated_after")
        updated_after = None
        if updated_after_raw is not None:
            updated_after = _parse_updated_after(updated_after_raw)
            if server_time - updated_after > TOMBSTONE_RETENTION:
                return Response(
                    {"detail": "updated_after is older than tombstone retention; do a full load"},
                    status=status.HTTP_410_GONE,
                )

        try:
            page_size = int(request.query_params.get("page_size", SYNC_PAGE_SIZE))
        except ValueError as exc:
            raise ParseError("Bad page_size") from exc
        page_size = max(1, min(page_size, SYNC_MAX_PAGE_SIZE))

        queryset = Rider.objects.select_related("user", "club").prefetch_related("clubgrade_set__club")
        if updated_after is not None:
            queryset = queryset.filter(updated__gt=updated_after)

        cursor = request.query_params.get("cursor")
        if cursor:
            cursor_updated, cursor_id = _decode_cursor(cursor)
            queryset = queryset.filter(Q(updated__gt=cursor_updated) | Q(updated=cursor_updated, id__gt=cursor_id))
        queryset = queryset.order_by("updated", "id")

        page = list(queryset[: page_size + 1])
        has_next = len(page) > page_size
        page = page[:page_size]

        next_url = None
        if has_next and page:
            from urllib.parse import quote

            params = []
            if updated_after_raw is not None:
                params.append(f"updated_after={quote(updated_after_raw, safe='')}")
            params.append(f"cursor={_encode_cursor(page[-1].updated, page[-1].id)}")
            params.append(f"page_size={page_size}")
            next_url = request.build_absolute_uri(f"{request.path}?{'&'.join(params)}")

        # tombstones are reported on the first page of a delta only; prune old ones
        deleted = []
        if updated_after is not None and not cursor:
            RiderTombstone.objects.filter(deleted_at__lt=server_time - TOMBSTONE_RETENTION).delete()
            deleted = RiderTombstone.objects.filter(deleted_at__gt=updated_after).order_by("deleted_at")

        payload = {
            "server_time": server_time,
            "next": next_url,
            "results": page,
            "deleted": deleted,
        }
        return Response(RiderSyncPageSerializer(payload).data)
