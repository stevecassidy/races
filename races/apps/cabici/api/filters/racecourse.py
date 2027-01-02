"""Race course catalogue filters."""

import django_filters

from races.apps.cabici.models import RaceCourse


class RaceCourseFilter(django_filters.FilterSet):
    class Meta:
        model = RaceCourse
        fields = {
            "name": ["exact", "icontains"],
            "shortname": ["exact", "icontains"],
        }
