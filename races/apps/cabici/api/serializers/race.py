"""Race serializer pair."""

from rest_framework import serializers

from races.apps.cabici.models import Race, RaceCourse


class RaceSerializer(serializers.ModelSerializer):
    club_id = serializers.IntegerField(read_only=True)
    location_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Race
        fields = [
            "id",
            "title",
            "date",
            "signontime",
            "starttime",
            "status",
            "club_id",
            "location_id",
            "category",
            "discipline",
            "licencereq",
            "grading",
            "description",
        ]
        read_only_fields = [
            "title",
            "date",
            "signontime",
            "starttime",
            "status",
            "category",
            "discipline",
            "licencereq",
            "grading",
            "description",
        ]


class RaceWriteSerializer(serializers.ModelSerializer):
    location = serializers.PrimaryKeyRelatedField(queryset=RaceCourse.objects.all())

    class Meta:
        model = Race
        fields = [
            "title",
            "date",
            "signontime",
            "starttime",
            "status",
            "category",
            "discipline",
            "licencereq",
            "grading",
            "description",
            "location",
        ]
