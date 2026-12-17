"""Pointscore serializer pair."""

from rest_framework import serializers

from races.apps.cabici.models import PointScore


class PointScoreSerializer(serializers.ModelSerializer):
    club_id = serializers.IntegerField(read_only=True)
    races = serializers.PrimaryKeyRelatedField(many=True, read_only=True)

    class Meta:
        model = PointScore
        fields = [
            "id",
            "club_id",
            "name",
            "points",
            "smallpoints",
            "smallthreshold",
            "participation",
            "races",
        ]
        read_only_fields = ["name", "points", "smallpoints", "smallthreshold", "participation"]


class PointScoreWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = PointScore
        fields = ["name", "points", "smallpoints", "smallthreshold", "participation"]
