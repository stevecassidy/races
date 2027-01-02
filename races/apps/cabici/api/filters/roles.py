"""Club role and user role filters."""

import django_filters

from races.apps.cabici.models import ClubRole, UserRole


class ClubRoleFilter(django_filters.FilterSet):
    class Meta:
        model = ClubRole
        fields = {
            "name": ["exact", "icontains"],
        }


class UserRoleFilter(django_filters.FilterSet):
    user = django_filters.NumberFilter(field_name="user_id")
    role = django_filters.NumberFilter(field_name="role_id")

    class Meta:
        model = UserRole
        fields = {
            "user": ["exact"],
            "role": ["exact"],
        }
