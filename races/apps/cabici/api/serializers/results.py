"""Race result serializer pair."""

from rest_framework import serializers

from races.apps.cabici.models import Race, RaceResult, Rider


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
