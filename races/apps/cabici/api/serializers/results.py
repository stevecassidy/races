"""Race result serializer pair, plus the race-day upload/download shapes (2.6)."""

from rest_framework import serializers

from races.apps.cabici.models import (
    GENDER_CHOICES,
    MEMBERSHIP_CATEGORY_CHOICES,
    Race,
    RaceResult,
    Rider,
)


class RaceResultSerializer(serializers.ModelSerializer):
    rider_name = serializers.SerializerMethodField()
    rider_id = serializers.IntegerField(source="rider.pk", read_only=True)
    race_id = serializers.IntegerField(source="race.pk", read_only=True)
    grade_change = serializers.SerializerMethodField()

    class Meta:
        model = RaceResult
        fields = [
            "id",
            "race_id",
            "rider_id",
            "rider_name",
            "grade",
            "usual_grade",
            "number",
            "place",
            "dnf",
            "grade_change",
        ]
        read_only_fields = ["grade", "usual_grade", "number", "place", "dnf"]

    def get_rider_name(self, obj) -> str:
        return str(obj.rider)

    def get_grade_change(self, obj) -> bool:
        return bool(obj.usual_grade) and obj.grade != obj.usual_grade


class RaceResultWriteSerializer(serializers.ModelSerializer):
    race = serializers.PrimaryKeyRelatedField(queryset=Race.objects.all(), required=False)
    rider = serializers.PrimaryKeyRelatedField(queryset=Rider.objects.all())

    class Meta:
        model = RaceResult
        fields = ["race", "rider", "grade", "usual_grade", "number", "place", "dnf"]


class MemberResultSerializer(serializers.ModelSerializer):
    """One of the authenticated member's own results, with race context (2.2)."""

    race_id = serializers.IntegerField(source="race.pk", read_only=True)
    race_title = serializers.CharField(source="race.title", read_only=True)
    race_date = serializers.DateField(source="race.date", read_only=True)
    club_slug = serializers.SerializerMethodField()
    grade_change = serializers.SerializerMethodField()

    class Meta:
        model = RaceResult
        fields = [
            "id",
            "race_id",
            "race_title",
            "race_date",
            "club_slug",
            "grade",
            "usual_grade",
            "number",
            "place",
            "dnf",
            "grade_change",
        ]
        read_only_fields = fields

    def get_club_slug(self, obj) -> str:
        return obj.race.club.slug if obj.race.club else ""

    def get_grade_change(self, obj) -> bool:
        return bool(obj.usual_grade) and obj.grade != obj.usual_grade


class MembershipVerificationSerializer(serializers.Serializer):
    """A membership verified at the track: the client chooses the category (A8)."""

    category = serializers.ChoiceField(choices=MEMBERSHIP_CATEGORY_CHOICES)
    date = serializers.DateField(help_text="Date the membership is valid to (YYYY-MM-DD)")
    club_slug = serializers.CharField(required=False, allow_null=True)


class NewRiderSerializer(serializers.Serializer):
    temp_id = serializers.CharField(help_text="Client-generated id, referred to by entries[].rider")
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    licenceno = serializers.CharField()
    email = serializers.EmailField(required=False, allow_null=True)
    club_slug = serializers.CharField(required=False, allow_null=True)
    gender = serializers.ChoiceField(choices=GENDER_CHOICES, required=False, allow_null=True)
    year_of_birth = serializers.IntegerField(required=False, allow_null=True, min_value=1900)
    grade = serializers.CharField(required=False, allow_null=True, help_text="Grade in the race's club")
    membership = MembershipVerificationSerializer(required=False, allow_null=True)


class UpdatedRiderSerializer(serializers.Serializer):
    id = serializers.IntegerField(help_text="Rider.id")
    email = serializers.EmailField(required=False, allow_null=True)
    first_name = serializers.CharField(required=False, allow_null=True)
    last_name = serializers.CharField(required=False, allow_null=True)
    licenceno = serializers.CharField(required=False, allow_null=True)
    club_slug = serializers.CharField(required=False, allow_null=True)
    gender = serializers.ChoiceField(choices=GENDER_CHOICES, required=False, allow_null=True)
    year_of_birth = serializers.IntegerField(required=False, allow_null=True, min_value=1900)
    membership = MembershipVerificationSerializer(required=False, allow_null=True)


class UploadEntrySerializer(serializers.Serializer):
    rider = serializers.CharField(
        help_text="Rider.id, or a temp_id from newriders[] in the same payload (temp ids must not parse as an integer)"
    )
    grade = serializers.CharField()
    number = serializers.IntegerField(required=False, allow_null=True)
    place = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    dnf = serializers.BooleanField(required=False, default=False)
    grade_change = serializers.BooleanField(required=False, default=False)


class ResultUploadSerializer(serializers.Serializer):
    """The race-day upload body: the race comes from the URL, never the payload."""

    newriders = NewRiderSerializer(many=True, required=False, default=list)
    updatedriders = UpdatedRiderSerializer(many=True, required=False, default=list)
    entries = UploadEntrySerializer(many=True, required=False, default=list)


class RaceEntrySerializer(serializers.Serializer):
    """One entry in the race-day download (keyed by rider_id, not a display string)."""

    rider_id = serializers.IntegerField(source="rider.pk")
    rider_name = serializers.SerializerMethodField()
    club_slug = serializers.SerializerMethodField()
    grade = serializers.CharField()
    usual_grade = serializers.CharField()
    grade_change = serializers.SerializerMethodField()
    number = serializers.IntegerField(allow_null=True)
    place = serializers.IntegerField(allow_null=True)
    dnf = serializers.BooleanField()

    def get_rider_name(self, obj) -> str:
        return str(obj.rider)

    def get_club_slug(self, obj) -> str:
        return obj.rider.club.slug if obj.rider.club else ""

    def get_grade_change(self, obj) -> bool:
        return bool(obj.usual_grade) and obj.grade != obj.usual_grade


class RaceEntriesSerializer(serializers.Serializer):
    """The race-day download envelope."""

    race_id = serializers.IntegerField()
    results_count = serializers.IntegerField()
    results_uploaded_at = serializers.DateTimeField(allow_null=True)
    entries = RaceEntrySerializer(many=True)


class UploadErrorSerializer(serializers.Serializer):
    code = serializers.CharField()
    message = serializers.CharField()
    ref = serializers.CharField()


class ResultUploadResponseSerializer(serializers.Serializer):
    ridermap = serializers.DictField(child=serializers.IntegerField())
    created = serializers.IntegerField()
    deleted = serializers.IntegerField()
    results_count = serializers.IntegerField()
    results_uploaded_at = serializers.DateTimeField(allow_null=True)
    errors = UploadErrorSerializer(many=True)
