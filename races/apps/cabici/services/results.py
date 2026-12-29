#!/usr/bin/python
#
# Copyright 2023 Steve Cassidy
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#      http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Race-day result upload (2.6 contract, ``docs/api-contract.md``).

The single place that turns an uploaded result payload into database state. It
is free of HTTP, so the v1 view is a thin projection and the legacy ``api.py``
view adapts its old payload shape through :func:`legacy_payload`.

The upload replaces every result for the race, deliberately: officials save
repeatedly to be sure the results reach the server, so a re-upload must always
succeed and leave the race in the state of the latest payload. New-rider
creation is idempotent (matched on the username key of name + licence), so a
resent payload does not duplicate riders.
"""

import datetime
from dataclasses import dataclass, field
from typing import Any

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.utils import timezone

from ..models import (
    MEMBERSHIP_CATEGORY_CLUB,
    MEMBERSHIP_SOURCE_RACEDAY,
    Club,
    ClubGrade,
    Membership,
    Race,
    RaceResult,
    Rider,
)
from .pointscore import recalculate, tally_race


def _unknown_club() -> Club:
    """The placeholder club for riders whose club we do not have on file.

    Created on demand, so a database that has never seen an unknown club slug
    does not gain an empty club row until it needs one.
    """

    club, _ = Club.objects.get_or_create(
        slug="Unknown",
        defaults={"name": "Unknown", "website": "http://unknown.invalid/"},
    )
    return club


class ResultUploadError(Exception):
    """The payload as a whole cannot be processed.

    Raised for a missing or unknown race. The view maps this to a 400;
    per-record problems that the upload tolerates are collected in
    :attr:`ResultUpload.errors` instead.
    """


@dataclass
class MembershipVerification:
    """A membership verified at the track (A8): client-chosen category and
    expiry date, stamped ``last_validated`` with ``source = raceday``."""

    category: str
    date: datetime.date
    club_slug: str | None = None


@dataclass
class NewRiderRecord:
    temp_id: str
    first_name: str
    last_name: str
    licenceno: str
    email: str | None = None
    club_slug: str | None = None
    gender: str | None = None
    year_of_birth: int | None = None
    grade: str | None = None
    membership: MembershipVerification | None = None


@dataclass
class UpdatedRiderRecord:
    id: int
    email: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    licenceno: str | None = None
    club_slug: str | None = None
    gender: str | None = None
    year_of_birth: int | None = None
    membership: MembershipVerification | None = None


@dataclass
class UploadEntry:
    rider: int | str  # a Rider.id, or a temp_id from newriders in the same payload
    grade: str
    number: int | None = None
    place: int | None = None
    dnf: bool = False
    grade_change: bool = False


@dataclass
class UploadPayload:
    newriders: list[NewRiderRecord] = field(default_factory=list)
    updatedriders: list[UpdatedRiderRecord] = field(default_factory=list)
    entries: list[UploadEntry] = field(default_factory=list)


@dataclass
class ResultUpload:
    """Outcome of a result upload.

    ``errors`` are the per-record problems the upload tolerated, as
    ``{"code", "message", "ref"}`` dicts (the response's ``errors`` array);
    ``ridermap`` maps the client's temporary rider ids to the real ones.
    ``deleted``/``created`` make the replace-all visible, which the silent
    delete-then-insert used to hide (D3).
    """

    ridermap: dict[str, int] = field(default_factory=dict)
    errors: list[dict[str, str]] = field(default_factory=list)
    deleted: int = 0
    created: int = 0


def _error(result: ResultUpload, code: str, message: str, ref: str) -> None:
    result.errors.append({"code": code, "message": message, "ref": ref})


def _apply_verified_membership(
    rider: Rider, verification: MembershipVerification, default_club: Club, result: ResultUpload, ref: str
) -> None:
    """Record a membership verified at the track.

    Same matching rule as the JustGo import: the rider's membership with that
    club expiring in the same year is updated, otherwise a new one is created.
    Either way it is stamped ``last_validated = now`` and
    ``source = raceday`` — a race-day check is a real validation.
    """

    club = None
    if verification.club_slug:
        club = Club.objects.filter(slug=verification.club_slug).first()
        if club is None:
            _error(result, "unknown_club", f"Unknown club '{verification.club_slug}' in membership ignored", ref)
    if club is None:
        club = rider.club or default_club

    membership = Membership.objects.filter(rider=rider, club=club, date__year=verification.date.year).first()
    try:
        with transaction.atomic():
            if membership is None:
                membership = Membership(rider=rider, club=club, date=verification.date, category=verification.category)
            else:
                membership.date = verification.date
                membership.category = verification.category
            membership.last_validated = timezone.now()
            membership.validation_error = ""
            membership.source = MEMBERSHIP_SOURCE_RACEDAY
            membership.save()
    except IntegrityError:
        _error(result, "membership_conflict", f"Conflicting membership for rider {rider.pk} not saved", ref)


def _upsert_club_grade(rider: Rider, club: Club, grade: str) -> None:
    cg = ClubGrade.objects.filter(rider=rider, club=club).first()
    if cg is None:
        ClubGrade(rider=rider, club=club, grade=grade).save()
    elif cg.grade != grade:
        cg.grade = grade
        cg.save()


@transaction.atomic
def upload_results(race: Race, payload: UploadPayload) -> ResultUpload:
    """Replace the results for ``race`` with ``payload``.

    Runs as one transaction: the race row is locked so two concurrent uploads
    serialise rather than interleaving their delete/insert (D3), and a failure
    anywhere leaves the race exactly as it was.
    """

    race = Race.objects.select_for_update().get(pk=race.pk)
    result = ResultUpload()
    ridermap = result.ridermap

    # new riders first, so entries can refer to their temp ids
    for i, record in enumerate(payload.newriders):
        ref = f"newriders[{i}]"
        club = None
        if record.club_slug:
            club = Club.objects.filter(slug=record.club_slug).first()
            if club is None:
                _error(result, "unknown_club", f"Unknown club '{record.club_slug}' in rider record ignored", ref)
        if club is None:
            club = _unknown_club()

        # idempotent: the username key is name + licence, so a resent payload
        # reuses the rider instead of duplicating them
        username = Rider.objects.make_username(record.first_name, record.last_name, record.licenceno)
        user, created = User.objects.get_or_create(username=username)
        user.first_name = record.first_name
        user.last_name = record.last_name
        if record.email is not None:
            user.email = record.email
        user.save()

        rider = Rider.objects.filter(user=user).first()
        if rider is None:
            rider = Rider(licenceno=record.licenceno, club=club, user=user)
        elif rider.club != club:
            rider.club = club
        rider.licenceno = record.licenceno
        if record.gender in ("M", "F"):
            rider.gender = record.gender
        if record.year_of_birth is not None:
            rider.year_of_birth = record.year_of_birth
        rider.save()

        if record.grade:
            _upsert_club_grade(rider, race.club, record.grade)
        if record.membership:
            _apply_verified_membership(rider, record.membership, race.club, result, ref)

        ridermap[record.temp_id] = rider.id

    # changes to known riders
    for i, update in enumerate(payload.updatedriders):
        ref = f"updatedriders[{i}]"
        rider = Rider.objects.select_related("user").filter(pk=update.id).first()
        if rider is None:
            _error(result, "unknown_rider", f"Ignored update for unknown rider ID {update.id}", ref)
            continue
        if update.club_slug:
            club = Club.objects.filter(slug=update.club_slug).first()
            if club is None:
                _error(result, "unknown_club", f"Unknown club '{update.club_slug}' in rider record ignored", ref)
            else:
                rider.club = club
        if update.licenceno is not None and rider.licenceno != update.licenceno:
            rider.licenceno = update.licenceno
        if update.gender in ("M", "F"):
            rider.gender = update.gender
        if update.year_of_birth is not None:
            rider.year_of_birth = update.year_of_birth
        if update.email is not None:
            rider.user.email = update.email
        if update.first_name is not None:
            rider.user.first_name = update.first_name
        if update.last_name is not None:
            rider.user.last_name = update.last_name
        rider.user.save()
        rider.save()

        if update.membership:
            _apply_verified_membership(rider, update.membership, race.club, result, ref)

    # entries: remove any existing results for this race, then create one
    # result per entry — the upload always replaces the whole result set.
    # A rider who already had a result keeps their stored usual_grade, so a
    # download/upload round trip preserves grade_change instead of resetting
    # it once the grade change has been applied
    existing_usual = {rr.rider_id: rr.usual_grade for rr in race.raceresult_set.all()}
    result.deleted = len(existing_usual)
    race.raceresult_set.all().delete()
    for i, entry in enumerate(payload.entries):
        ref = f"entries[{i}]"

        rider_id = entry.rider
        if isinstance(rider_id, str):
            # a temp id from newriders in this payload; temp ids that parse as
            # an integer are treated as real ids (documented in the contract)
            if rider_id in ridermap:
                rider_id = ridermap[rider_id]
            else:
                try:
                    rider_id = int(rider_id)
                except ValueError:
                    _error(
                        result,
                        "unknown_temp_id",
                        f"Ignored result record with unknown temporary rider ID ({entry.rider})",
                        ref,
                    )
                    continue

        rider = Rider.objects.filter(pk=rider_id).first()
        if rider is None:
            _error(
                result,
                "unknown_rider",
                f"Rider (id={rider_id}) not found for result (grade {entry.grade}, number {entry.number})",
                ref,
            )
            continue

        if rider.id in existing_usual:
            usual_grade = existing_usual[rider.id]
        elif race.club.slug in rider.grades:
            usual_grade = rider.grades[race.club.slug]
        else:
            usual_grade = entry.grade
            ClubGrade(rider=rider, club=race.club, grade=usual_grade).save()

        if usual_grade != entry.grade and entry.grade_change:
            # A9: an in-race grade change updates the rider's club grade
            _upsert_club_grade(rider, race.club, entry.grade)

        race_result = RaceResult(
            rider=rider,
            race=race,
            grade=entry.grade,
            number=entry.number,
            usual_grade=usual_grade,
            # NULL is the canonical "not placed"
            place=entry.place or None,
            dnf=bool(entry.dnf),
        )
        try:
            # a savepoint keeps one rejected row from aborting the upload
            with transaction.atomic():
                race_result.save()
        except IntegrityError:
            # a duplicate bib within a grade: report it rather than drop the
            # result silently. The race row is locked, so this is a genuine
            # duplicate in the payload, not another upload interleaving
            _error(
                result,
                "duplicate_number",
                f"Ignored duplicate result for rider {rider.id} in grade {entry.grade} (number {entry.number})",
                ref,
            )
        else:
            result.created += 1

    # once results are in place, we tally the pointscores for this race
    if result.deleted > 0:
        # need to recalculate pointscores since we've deleted results
        for ps in race.pointscore_set.all():
            recalculate(ps)
    else:
        # can just tally these results
        tally_race(race)

    race.results_uploaded_at = timezone.now()
    race.save(update_fields=["results_uploaded_at"])

    return result


def payload_from_validated(data: dict[str, Any]) -> UploadPayload:
    """Build a typed :class:`UploadPayload` from validated serializer data."""

    def membership(value):
        if not value:
            return None
        return MembershipVerification(
            category=value["category"],
            date=value["date"],
            club_slug=value.get("club_slug"),
        )

    return UploadPayload(
        newriders=[
            NewRiderRecord(
                temp_id=r["temp_id"],
                first_name=r["first_name"],
                last_name=r["last_name"],
                licenceno=r["licenceno"],
                email=r.get("email"),
                club_slug=r.get("club_slug"),
                gender=r.get("gender"),
                year_of_birth=r.get("year_of_birth"),
                grade=r.get("grade"),
                membership=membership(r.get("membership")),
            )
            for r in data.get("newriders", [])
        ],
        updatedriders=[
            UpdatedRiderRecord(
                id=r["id"],
                email=r.get("email"),
                first_name=r.get("first_name"),
                last_name=r.get("last_name"),
                licenceno=r.get("licenceno"),
                club_slug=r.get("club_slug"),
                gender=r.get("gender"),
                year_of_birth=r.get("year_of_birth"),
                membership=membership(r.get("membership")),
            )
            for r in data.get("updatedriders", [])
        ],
        entries=[
            UploadEntry(
                rider=e["rider"],
                grade=e["grade"],
                number=e.get("number"),
                place=e.get("place"),
                dnf=e.get("dnf", False),
                grade_change=e.get("grade_change", False),
            )
            for e in data.get("entries", [])
        ],
    )


def legacy_payload(race_id, data: dict[str, Any]) -> tuple[Race, UploadPayload]:
    """Adapt the legacy ``api.py`` upload body (kept until 2.8) to the typed
    2.6 payload: ``riders`` splits into new (``ID...`` temp ids) and updated
    riders, ``member_date``/``dob`` map to membership verification and
    year of birth."""

    if race_id is None:
        raise ResultUploadError("Invalid JSON for race results: require 'race'")
    race = Race.objects.get(pk=race_id)
    payload = UploadPayload()
    for record in data.get("riders", []):
        if "id" not in record:
            continue
        mv = None
        if "member_date" in record:
            try:
                mv = MembershipVerification(
                    category=MEMBERSHIP_CATEGORY_CLUB,
                    date=datetime.date.fromisoformat(record["member_date"]),
                    club_slug=record.get("clubslug"),
                )
            except ValueError:
                mv = None
        yob = None
        if "dob" in record:
            try:
                dob = datetime.date.fromisoformat(record["dob"])
                yob = None if dob == datetime.date(1970, 1, 1) else dob.year
            except ValueError:
                yob = None
        if str(record["id"]).startswith("ID"):
            payload.newriders.append(
                NewRiderRecord(
                    temp_id=str(record["id"]),
                    first_name=record["first_name"],
                    last_name=record["last_name"],
                    licenceno=record["licenceno"],
                    email=record.get("email"),
                    club_slug=record.get("clubslug"),
                    gender=record.get("gender"),
                    year_of_birth=yob,
                    grade=record.get("grade"),
                    membership=mv,
                )
            )
        else:
            payload.updatedriders.append(
                UpdatedRiderRecord(
                    id=int(record["id"]),
                    first_name=record.get("first_name"),
                    last_name=record.get("last_name"),
                    licenceno=record.get("licenceno"),
                    email=record.get("email"),
                    club_slug=record.get("clubslug"),
                    gender=record.get("gender"),
                    year_of_birth=yob,
                    membership=mv,
                )
            )
    for entry in data.get("entries", []):
        if "rider" not in entry or "grade" not in entry:
            raise ResultUploadError("Missing fields in JSON entry")
        payload.entries.append(
            UploadEntry(
                rider=entry["rider"],
                grade=entry["grade"],
                number=entry.get("number", 999),
                place=entry.get("place"),
                dnf=bool(entry.get("dnf")),
                grade_change=_truthy(entry.get("grade_change")),
            )
        )
    return race, payload


def _truthy(value: Any) -> bool:
    """Interpret a truth value from a legacy payload.

    Both race-day clients send ``grade_change`` as a JSON boolean; the
    template-era ``"y"``/``"n"`` strings are still accepted (A9).
    """

    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in ("y", "yes", "true", "1")
    if isinstance(value, int):
        return value != 0
    return False
