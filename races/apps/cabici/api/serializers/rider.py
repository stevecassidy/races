"""Global rider serializer pair (cross-club race-day identity)."""

from django.contrib.auth.models import User
from drf_spectacular.utils import extend_schema_field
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


class MembershipSyncSerializer(serializers.Serializer):
    """The rider's current membership, in the race-day sync shape."""

    club_slug = serializers.SerializerMethodField()
    category = serializers.CharField()
    date = serializers.DateField(allow_null=True)
    allows_racing = serializers.BooleanField()
    source = serializers.CharField()
    last_validated = serializers.DateTimeField(allow_null=True)

    def get_club_slug(self, obj) -> str:
        return obj.club.slug if obj.club else ""


class RiderSyncSerializer(serializers.Serializer):
    """One rider in the race-day cache shape: identity, details, grades and
    current membership, with the ``updated`` delta-sync timestamp."""

    id = serializers.IntegerField()
    first_name = serializers.SerializerMethodField()
    last_name = serializers.SerializerMethodField()
    club_slug = serializers.SerializerMethodField()
    licenceno = serializers.CharField()
    gender = serializers.CharField()
    year_of_birth = serializers.IntegerField(allow_null=True)
    grades = serializers.SerializerMethodField()
    membership = serializers.SerializerMethodField()
    updated = serializers.DateTimeField()

    def get_first_name(self, obj) -> str:
        return obj.user.first_name

    def get_last_name(self, obj) -> str:
        return obj.user.last_name

    def get_club_slug(self, obj) -> str:
        return obj.club.slug if obj.club else ""

    def get_grades(self, obj) -> dict:
        return {cg.club.slug: cg.grade for cg in obj.clubgrade_set.all()}

    @extend_schema_field(MembershipSyncSerializer(allow_null=True))
    def get_membership(self, obj):
        membership = obj.current_membership
        if membership is None:
            return None
        return MembershipSyncSerializer(membership).data


class RiderTombstoneSerializer(serializers.Serializer):
    id = serializers.IntegerField(source="rider_id")
    replaced_by = serializers.IntegerField(allow_null=True, source="replaced_by_id")
    deleted_at = serializers.DateTimeField()


class RiderSyncPageSerializer(serializers.Serializer):
    """One page of the rider sync feed (2.6 contract)."""

    server_time = serializers.DateTimeField()
    next = serializers.CharField(allow_null=True)
    results = RiderSyncSerializer(many=True)
    deleted = RiderTombstoneSerializer(many=True)
