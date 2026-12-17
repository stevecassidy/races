"""The global rider viewset for cross-club race-day lookup."""

from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets

from races.apps.cabici.api.filters import RiderFilter
from races.apps.cabici.api.pagination import StandardResultsSetPagination
from races.apps.cabici.api.permissions import ClubOfficialPermission
from races.apps.cabici.api.serializers import RiderSerializer, RiderWriteSerializer
from races.apps.cabici.api.views.base import ReadWriteSerializerMixin, read_responses
from races.apps.cabici.models import Rider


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
