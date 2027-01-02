"""Club role and user role serializer pairs."""

from django.contrib.auth.models import User
from rest_framework import serializers

from races.apps.cabici.models import Club, ClubRole, UserRole


class ClubRoleSerializer(serializers.ModelSerializer):
    shortname = serializers.CharField(read_only=True)

    class Meta:
        model = ClubRole
        fields = [
            "id",
            "name",
            "shortname",
        ]
        read_only_fields = ["name"]


class ClubRoleWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClubRole
        fields = ["name"]


class UserRoleSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source="user.pk", read_only=True)
    club_id = serializers.IntegerField(source="club.pk", read_only=True)
    role_id = serializers.IntegerField(source="role.pk", read_only=True)
    role_name = serializers.CharField(source="role.name", read_only=True)

    class Meta:
        model = UserRole
        fields = [
            "id",
            "user_id",
            "club_id",
            "role_id",
            "role_name",
        ]


# ---------------------------------------------------------------------------
# Write serializers: the request contract. Owners come from the URL on
# club-prefixed routes (race/club stay optional because the view injects
# them before validation).
# ---------------------------------------------------------------------------


class UserRoleWriteSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())
    club = serializers.PrimaryKeyRelatedField(queryset=Club.objects.all(), required=False)
    role = serializers.PrimaryKeyRelatedField(queryset=ClubRole.objects.all())

    class Meta:
        model = UserRole
        fields = ["user", "club", "role"]
