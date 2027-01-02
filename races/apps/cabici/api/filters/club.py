"""Club catalogue filters."""

import django_filters

from races.apps.cabici.models import Club


class ClubFilter(django_filters.FilterSet):
    class Meta:
        model = Club
        fields = {
            "slug": ["exact", "icontains"],
            "manage_races": ["exact"],
            "manage_members": ["exact"],
            "manage_results": ["exact"],
        }
