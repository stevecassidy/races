"""Rider filters, including the delta-sync ``changed`` argument."""

import datetime

import django_filters
from rest_framework.exceptions import ValidationError

from races.apps.cabici.models import Rider


class RiderFilter(django_filters.FilterSet):
    official = django_filters.BooleanFilter()
    gender = django_filters.CharFilter()
    email = django_filters.CharFilter(field_name="user__email", lookup_expr="icontains")
    changed = django_filters.CharFilter(
        method="filter_changed",
        help_text="Unix timestamp in seconds; return only riders updated after this time (delta sync, C8)",
    )

    def filter_changed(self, queryset, name, value):
        """Delta-sync filter: riders touched since a Unix timestamp.

        Mirrors the legacy rider list semantics the race-day client relies on;
        `Rider.updated` is kept honest by the signals in `signals.py`.
        """

        try:
            since = datetime.datetime.fromtimestamp(int(value), datetime.UTC)
        except (TypeError, ValueError, OSError, OverflowError) as exc:
            raise ValidationError("Bad timestamp format for changed argument") from exc
        return queryset.filter(updated__gt=since)

    class Meta:
        model = Rider
        fields = {
            "official": ["exact"],
            "gender": ["exact", "icontains"],
            "licenceno": ["exact", "icontains"],
            "user__first_name": ["icontains"],
            "user__last_name": ["icontains"],
        }
