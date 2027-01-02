"""Race and pointscore filters."""

import django_filters

from races.apps.cabici.models import PointScore, Race


class RaceFilter(django_filters.FilterSet):
    date_after = django_filters.DateFilter(field_name="date", lookup_expr="gte")
    date_before = django_filters.DateFilter(field_name="date", lookup_expr="lte")

    class Meta:
        model = Race
        fields = {
            "status": ["exact", "in"],
            "discipline": ["exact", "in"],
            "category": ["exact", "in"],
            "date": ["exact", "gte", "lte"],
        }


class PointScoreFilter(django_filters.FilterSet):
    class Meta:
        model = PointScore
        fields = {
            "name": ["exact", "icontains"],
        }
