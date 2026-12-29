"""Permission rules for the contract-first v1 API."""

from django.contrib.auth.models import AnonymousUser
from rest_framework.permissions import SAFE_METHODS, BasePermission

from races.apps.cabici.models import (
    Club,
    ClubRole,
    ContentPage,
    PointScore,
    Post,
    Race,
    RaceCourse,
    RaceResult,
    Rider,
    UserRole,
)


def user_is_club_official(user, club=None) -> bool:
    """Return whether ``user`` is an official of ``club``.

    A superuser can administer every club.  Ordinary writes require an
    authenticated user with a Rider profile marked as official.  When no club
    is supplied, the caller is asking whether the user is an official of any
    club; this is used for global resources and creates whose owning club is
    not represented in the request yet.
    """

    if isinstance(user, AnonymousUser) or not getattr(user, "is_authenticated", False):
        return False
    if user.is_superuser:
        return True

    rider = Rider.objects.select_related("club").filter(user=user).first()
    if rider is None or not rider.official:
        return False
    if club is None:
        return True

    return rider.club_id == getattr(club, "pk", club)


def club_for_object(obj):
    """Return the owning club for an API object, if it has one."""

    if isinstance(obj, (Race, PointScore, UserRole, Post)):
        return obj.club
    if isinstance(obj, ContentPage):
        # null for global pages, which are written by superusers only
        # (SuperuserWritePermission), never by club officials
        return obj.club
    if isinstance(obj, Rider):
        # Rider identity/details are global. Club-specific membership status is
        # a separate deferred API concern; any club official may verify a
        # rider's details for race-day operations.
        return None
    if isinstance(obj, RaceResult):
        return obj.race.club
    return None


def club_for_request(view, request):
    """Resolve the owning club for a write.

    Club-scoped views carry their club in the URL, so the URL club is the only
    owner a write can target. Global resources (clubs, racecourses, club
    roles) have no owning club to check and any club official may write them.
    """

    get_club = getattr(view, "get_club", None)
    if get_club is None:
        return None
    return get_club()


class ClubOfficialPermission(BasePermission):
    """Allow reads publicly and writes only to club officials.

    Existing v1 resources are public read endpoints.  For an existing object,
    the owning club is checked.  For an unowned global object, or a create
    without an owning-club field in the current write shape, any club official
    may write.  Superusers bypass the club check.
    """

    message = "Only a club official may make this change."

    def has_permission(self, request, view) -> bool:
        if request.method in SAFE_METHODS:
            return True

        club = club_for_request(view, request) if request.method == "POST" else None
        return user_is_club_official(request.user, club)

    def has_object_permission(self, request, view, obj) -> bool:
        if request.method in SAFE_METHODS:
            return True

        if isinstance(obj, (Club, RaceCourse, ClubRole, Rider)):
            # These are global resources, so any club official may write them.
            return user_is_club_official(request.user)

        owner = club_for_object(obj)
        if owner is None:
            return False

        return user_is_club_official(request.user, owner)


class AnyClubOfficialPermission(BasePermission):
    """Allow only authenticated club officials (of any club) or superusers.

    Used for the race-day rider sync feed (2.6): a bulk export of every rider
    with membership status, so it is not a public read.
    """

    message = "Only a club official may access this."

    def has_permission(self, request, view) -> bool:
        return user_is_club_official(request.user)


class SuperuserWritePermission(BasePermission):
    """Allow reads publicly and writes only to superusers.

    Used for site-wide resources that belong to no club, such as global
    content pages.
    """

    message = "Only a site administrator may make this change."

    def has_permission(self, request, view) -> bool:
        if request.method in SAFE_METHODS:
            return True
        return bool(getattr(request.user, "is_superuser", False))
