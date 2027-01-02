"""Canonical v1 API serializers, one module per resource."""

from .auth import (
    AuthLogoutSerializer,
    AuthPasswordResetConfirmSerializer,
    AuthPasswordResetRequestSerializer,
    AuthProfileSerializer,
    AuthRegisterSerializer,
    profile_payload,
)
from .club import ClubSerializer, ClubWriteSerializer
from .content import ContentPageSerializer, ContentPageWriteSerializer, PostSerializer, PostWriteSerializer
from .pointscore import PointScoreSerializer, PointScoreWriteSerializer
from .race import RaceSerializer, RaceWriteSerializer
from .racecourse import RaceCourseSerializer, RaceCourseWriteSerializer
from .results import (
    MemberResultSerializer,
    RaceEntriesSerializer,
    RaceEntrySerializer,
    RaceResultSerializer,
    RaceResultWriteSerializer,
    ResultUploadResponseSerializer,
    ResultUploadSerializer,
)
from .rider import (
    RiderSerializer,
    RiderSyncPageSerializer,
    RiderSyncSerializer,
    RiderTombstoneSerializer,
    RiderWriteSerializer,
)
from .roles import ClubRoleSerializer, ClubRoleWriteSerializer, UserRoleSerializer, UserRoleWriteSerializer

__all__ = [
    "ClubSerializer",
    "ClubWriteSerializer",
    "RiderSerializer",
    "RiderWriteSerializer",
    "RiderSyncSerializer",
    "RiderSyncPageSerializer",
    "RiderTombstoneSerializer",
    "RaceSerializer",
    "RaceWriteSerializer",
    "PointScoreSerializer",
    "PointScoreWriteSerializer",
    "RaceCourseSerializer",
    "RaceCourseWriteSerializer",
    "RaceResultSerializer",
    "RaceResultWriteSerializer",
    "RaceEntriesSerializer",
    "RaceEntrySerializer",
    "ResultUploadSerializer",
    "ResultUploadResponseSerializer",
    "ClubRoleSerializer",
    "ClubRoleWriteSerializer",
    "UserRoleSerializer",
    "UserRoleWriteSerializer",
    "AuthRegisterSerializer",
    "AuthProfileSerializer",
    "profile_payload",
    "MemberResultSerializer",
    "AuthPasswordResetRequestSerializer",
    "AuthPasswordResetConfirmSerializer",
    "AuthLogoutSerializer",
    "ContentPageSerializer",
    "ContentPageWriteSerializer",
    "PostSerializer",
    "PostWriteSerializer",
]
