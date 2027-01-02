"""The club directory serializer pair."""

from rest_framework import serializers

from races.apps.cabici.models import Club


class ClubSerializer(serializers.ModelSerializer):
    class Meta:
        model = Club
        fields = [
            "id",
            "name",
            "slug",
            "website",
            "contact",
            "manage_races",
            "manage_members",
            "manage_results",
        ]
        read_only_fields = ["name", "slug", "website", "contact", "manage_races", "manage_members", "manage_results"]


class ClubWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Club
        fields = ["name", "slug", "website", "contact", "manage_races", "manage_members", "manage_results"]
