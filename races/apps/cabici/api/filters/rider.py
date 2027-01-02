"""Rider filters. Delta sync lives on ``GET /riders/sync/`` (2.6), not here."""

import django_filters

from races.apps.cabici.models import Rider


class RiderFilter(django_filters.FilterSet):
    official = django_filters.BooleanFilter()
    gender = django_filters.CharFilter()
    email = django_filters.CharFilter(field_name="user__email", lookup_expr="icontains")

    class Meta:
        model = Rider
        fields = {
            "official": ["exact"],
            "gender": ["exact", "icontains"],
            "licenceno": ["exact", "icontains"],
            "user__first_name": ["icontains"],
            "user__last_name": ["icontains"],
        }
