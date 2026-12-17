"""Global rider serializer pair (cross-club race-day identity)."""

from django.contrib.auth.models import User
from rest_framework import serializers

from races.apps.cabici.models import Rider


class RiderSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    email = serializers.SerializerMethodField()
    user_id = serializers.IntegerField(read_only=True)
    club_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Rider
        fields = [
            "id",
            "full_name",
            "user_id",
            "club_id",
            "licenceno",
            "gender",
            "year_of_birth",
            "official",
            "email",
            "postcode",
            "updated",
        ]
        read_only_fields = ["licenceno", "gender", "year_of_birth", "official", "postcode"]

    def get_full_name(self, obj) -> str:
        return str(obj)

    def get_email(self, obj) -> str:
        return obj.user.email


class RiderWriteSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())

    class Meta:
        model = Rider
        fields = ["user", "licenceno", "gender", "year_of_birth", "official", "postcode"]
