"""Permission rules for the contract-first v1 API."""

from django.contrib.auth.models import AnonymousUser
from rest_framework.permissions import SAFE_METHODS, BasePermission

from races.apps.cabici.models import Club, ClubRole, PointScore, Race, RaceCourse, RaceResult, Rider, UserRole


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

    if isinstance(obj, (Race, Rider, PointScore, UserRole)):
        return obj.club
    if isinstance(obj, RaceResult):
        return obj.race.club
    return None


def club_for_request(view, request):
    """Resolve an owning club from a create payload where the API supports it.

    Most v1 serializers deliberately keep foreign keys read-only until the
    write shapes are split out.  RaceResult and UserRole already accept their
    owning relation, so constrain those creates immediately.  Other creates
    are checked as "official of any club" until their write contracts expose
    an owning club (the serializer hardening phase).
    """

    owner_field = getattr(view, "permission_owner_field", None)
    owner_id = request.data.get(owner_field) if owner_field else None
    if not owner_id:
        return None

    if owner_field == "race":
        return Race.objects.filter(pk=owner_id).values_list("club", flat=True).first()
    if owner_field == "club":
        return Club.objects.filter(pk=owner_id).first()
    return None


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

        if isinstance(obj, (Club, RaceCourse, ClubRole)):
            # These are global resources, so any club official may write them.
            return user_is_club_official(request.user)

        owner = club_for_object(obj)
        if owner is None:
            return False

        # RaceResult and UserRole accept their owning relation in the current
        # write shape.  On update, check the submitted relation too so an
        # official cannot move an object into another club's namespace.
        submitted_owner = club_for_request(view, request) if request.method in {"PUT", "PATCH"} else None
        if submitted_owner is not None:
            owner = submitted_owner

        return user_is_club_official(request.user, owner)
