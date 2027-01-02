"""Race course catalogue serializer pair."""

from rest_framework import serializers

from races.apps.cabici.models import RaceCourse


class RaceCourseSerializer(serializers.ModelSerializer):
    class Meta:
        model = RaceCourse
        fields = [
            "id",
            "name",
            "shortname",
            "location",
        ]
        read_only_fields = ["name", "shortname", "location"]


class RaceCourseWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = RaceCourse
        fields = ["name", "shortname", "location"]
