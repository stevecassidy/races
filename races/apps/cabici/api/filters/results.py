"""Race result filters."""

import django_filters

from races.apps.cabici.models import RaceResult


class RaceResultFilter(django_filters.FilterSet):
    rider = django_filters.NumberFilter(field_name="rider_id")
    place_after = django_filters.NumberFilter(field_name="place", lookup_expr="gte")
    place_before = django_filters.NumberFilter(field_name="place", lookup_expr="lte")
    dnf = django_filters.BooleanFilter()

    class Meta:
        model = RaceResult
        fields = {
            "rider": ["exact"],
            "grade": ["exact", "icontains"],
            "usual_grade": ["exact", "icontains"],
            "dnf": ["exact"],
            "place": ["exact", "gte", "lte"],
        }
