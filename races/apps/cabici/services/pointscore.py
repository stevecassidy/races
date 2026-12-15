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

"""Pointscore scoring and tallying.

Moved off the models (C2): the rules are domain operations, and the write
operations own their transaction so a caller cannot leave a tally half-applied.
The read accessors that just project a pointscore's own state -- ``current()``,
``tabulate()``, ``audit()`` -- stay on the model.

The scale is read from the pointscore's own fields (A1). ``TINY_RACE_FIELD`` /
``TINY_RACE_POINTS`` are the one rule with no model field: a WMCC-specific
residual that would need a migration and admin work to become configurable.

The bulk paths (``recalculate``, ``tally_race``) batch their lookups (C11):
field sizes, current grades, promotion windows and tally rows are read in a
handful of queries instead of one query per result, and the tallies are written
back in one pass.
"""

import datetime
import json
from functools import cache

from django.db import transaction
from django.db.models import Count, Q

from ..models import Club, ClubGrade, PointScore, PointscoreTally, Race, RaceResult, RaceStaff
from .officials import promotion

# A grade field smaller than this races for a fixed amount rather than the
# configured scale. Unlike points/smallpoints/smallthreshold/participation these
# two have no PointScore field (MODEL_REVIEW.md A1): a residual WMCC rule that
# would need a migration and admin/UI work to become configurable.
TINY_RACE_FIELD = 6
TINY_RACE_POINTS = 3


@cache
def _parse_int_list(value: str) -> tuple[int, ...]:
    """Parse a comma-separated integer list, cached by its string value."""

    return tuple(int(n.strip()) for n in value.split(","))


def get_points(pointscore: PointScore) -> list[int]:
    """Return the configured points for placings in a large race."""

    return list(_parse_int_list(pointscore.points))


def get_smallpoints(pointscore: PointScore) -> list[int]:
    """Return the configured points for placings in a small race."""

    return list(_parse_int_list(pointscore.smallpoints))


def score(
    pointscore: PointScore, result: RaceResult, numberriders: int, promote: bool | None = None
) -> tuple[int, str]:
    """Calculate the points for this placing using the pointscore's own scale.

    Returns ``(points, reason)`` where reason explains the score. ``promote`` is
    the rider's promotion eligibility as of the race date; callers that have
    batched the lookup (recalculate, tally_race) pass it in, everyone else
    leaves it to be computed here.
    """

    points = get_points(pointscore)
    smallpoints = get_smallpoints(pointscore)
    participation = pointscore.participation
    smallthreshold = pointscore.smallthreshold
    if promote is None:
        promote = promotion(result.race.club, result.rider, when=result.race.date)

    if not result.place:
        return participation, "Participation"
    if promote:
        return participation, "Rider eligible for promotion"
    if result.grade > result.usual_grade:
        return participation, "Riding below normal grade"
    if numberriders < TINY_RACE_FIELD:
        # a field this small races for a fixed amount
        if result.place == 1:
            return TINY_RACE_POINTS, "Placed 1 in small race < %d riders" % TINY_RACE_FIELD
        return participation, "Participation, small race < %d riders" % TINY_RACE_FIELD
    if numberriders <= smallthreshold:
        if result.place - 1 < len(smallpoints):
            return (
                smallpoints[result.place - 1],
                "Placed %s in race <= %d riders" % (result.place, smallthreshold),
            )
        return participation, "Participation, race <= %d riders" % smallthreshold
    else:
        if result.place - 1 < len(points):
            return points[result.place - 1], "Placed %s in race" % result.place
        return participation, "Participation"


def _tally(pointscore: PointScore, result: RaceResult) -> None:
    """Add this result's points to the pointscore.

    The caller owns the transaction; the public :func:`tally` wraps this.
    """

    # check that this race is part of this pointscore
    if pointscore.races.filter(pk=result.race.pk).count() == 0:
        return

    number_in_grade = RaceResult.objects.filter(race=result.race, grade=result.grade).count()
    points, reason = score(pointscore, result, number_in_grade)

    tally, created = PointscoreTally.objects.get_or_create(rider=result.rider, pointscore=pointscore)

    reason += " : " + str(result.race)

    tally.add(points, reason)


@transaction.atomic
def tally(pointscore: PointScore, result: RaceResult) -> None:
    """Add one result's points to a pointscore in its own transaction."""

    _tally(pointscore, result)


def _tally_helpers(pointscore: PointScore, race: Race) -> None:
    """Add points for helpers in this race. The caller owns the transaction."""

    # no points if there are no results for this race yet
    results = race.raceresult_set.all()
    if results.count() == 0:
        return

    for staff in RaceStaff.objects.filter(race=race):
        tally, created = PointscoreTally.objects.get_or_create(rider=staff.rider, pointscore=pointscore)

        in_this_race = False
        if not created:
            # staff has some results already, check if they are in this race
            for reason in tally.audit_trail():
                if str(race) in reason[1]:
                    in_this_race = True
        # if staff also got points for the race, they get a max
        # of 3 points for helping
        if in_this_race:
            points = 3 - tally.points
        else:
            points = 3

        if points > 0:
            reason = staff.role.name + " in race: " + str(race)
            tally.add(points, reason)


@transaction.atomic
def tally_helpers(pointscore: PointScore, race: Race) -> None:
    """Add helper points for one race in its own transaction."""

    _tally_helpers(pointscore, race)


class _Accumulator:
    """In-memory stand-in for a tally row, accumulated before one bulk write.

    Mirrors ``PointscoreTally.add()`` so the batched paths produce identical
    tallies and audit trails to the per-row implementation (C11).
    """

    def __init__(self, points: int = 0, eventcount: int = 0, reasons: list[tuple[int, str]] | None = None):
        self.points = points
        self.eventcount = eventcount
        self.reasons = reasons if reasons is not None else []

    def add(self, points: int, reason: str) -> None:
        self.points += points
        self.reasons.append((points, reason))
        self.eventcount += 1


def _field_sizes(races: list[Race]) -> dict[tuple[int, str], int]:
    """Number of results per (race, grade) for a set of races, in one query."""

    return {
        (row["race"], row["grade"]): row["n"]
        for row in RaceResult.objects.filter(race__in=races).values("race", "grade").annotate(n=Count("pk"))
    }


def _current_grades(clubs) -> dict[tuple[int, int], str]:
    """Current grade per (club, rider) for a set of clubs, in one query."""

    return {
        (club_id, rider_id): grade
        for club_id, rider_id, grade in ClubGrade.objects.filter(club__in=clubs).values_list("club", "rider", "grade")
    }


def _promotion_flags(
    club: Club, when: datetime.date, rider_ids: set[int], grades: dict[tuple[int, int], str]
) -> dict[int, bool]:
    """Promotion eligibility for many riders as of one race date, in one query.

    Batched equivalent of calling :func:`officials.promotion` per rider (C11).
    Uses the same window (the 365 days strictly before ``when``), the same
    thresholds (3 wins or 7 placings in the rider's current grade) and the
    same A-grade exemption. Placings are the top 3 in grade, so wins are a
    subset of them and one grouped query serves both counts.
    """

    if not rider_ids:
        return {}

    start = when - datetime.timedelta(days=365)
    counts = {
        (row["rider"], row["grade"]): (row["places"], row["wins"])
        for row in RaceResult.objects.filter(
            race__club=club,
            race__date__gt=start,
            race__date__lt=when,
            place__gt=0,
            place__lte=3,
            rider_id__in=rider_ids,
        )
        .values("rider", "grade")
        .annotate(places=Count("pk"), wins=Count("pk", filter=Q(place=1)))
    }

    flags = {}
    for rider_id in rider_ids:
        grade = grades.get((club.pk, rider_id))
        if grade == "A":
            flags[rider_id] = False
        else:
            places, wins = counts.get((rider_id, grade), (0, 0))
            flags[rider_id] = wins >= 3 or places >= 7
    return flags


def _accrue_tally(rows: dict[int, _Accumulator], result: RaceResult, points: int, reason: str) -> None:
    """Add one scored result to the in-memory tally for its rider."""

    row = rows.setdefault(result.rider_id, _Accumulator())
    row.add(points, reason + " : " + str(result.race))


def _accrue_helpers(rows: dict[int, _Accumulator], race: Race, staff: list[RaceStaff]) -> None:
    """Add helper points for one race to the in-memory tallies (C11)."""

    for member in staff:
        row = rows.setdefault(member.rider_id, _Accumulator())
        # a helper who also scored in this race gets at most 3 points
        in_this_race = any(str(race) in reason for _, reason in row.reasons)
        points = 3 - row.points if in_this_race else 3

        if points > 0:
            row.add(points, member.role.name + " in race: " + str(race))


@transaction.atomic
def recalculate(pointscore: PointScore) -> None:
    """Recalculate all points for a pointscore from scratch, atomically.

    Field sizes, promotion windows, staff duty rows and tally rows are each
    loaded in a handful of queries and the tallies are written back in one
    ``bulk_create`` (C11). The result is identical to tallying race by race.
    """

    PointscoreTally.objects.filter(pointscore=pointscore).delete()

    races = list(pointscore.races.select_related("club").order_by("date"))
    if not races:
        return

    field_sizes = _field_sizes(races)
    grades = _current_grades({race.club for race in races})
    results_by_race: dict[int, list[RaceResult]] = {}
    for result in RaceResult.objects.filter(race__in=races).select_related("race"):
        results_by_race.setdefault(result.race_id, []).append(result)
    staff_by_race: dict[int, list[RaceStaff]] = {}
    for member in RaceStaff.objects.filter(race__in=races).select_related("role"):
        staff_by_race.setdefault(member.race_id, []).append(member)

    rows: dict[int, _Accumulator] = {}
    for race in races:
        results = results_by_race.get(race.pk, [])
        flags = _promotion_flags(race.club, race.date, {result.rider_id for result in results}, grades)

        for result in results:
            points, reason = score(
                pointscore, result, field_sizes.get((race.pk, result.grade), 0), promote=flags[result.rider_id]
            )
            _accrue_tally(rows, result, points, reason)

        # helpers only score when the race has results
        if results:
            _accrue_helpers(rows, race, staff_by_race.get(race.pk, []))

    PointscoreTally.objects.bulk_create(
        PointscoreTally(
            rider_id=rider_id,
            pointscore=pointscore,
            points=row.points,
            eventcount=row.eventcount,
            audit=json.dumps(row.reasons),
        )
        for rider_id, row in rows.items()
    )


@transaction.atomic
def tally_race(race: Race) -> None:
    """Tally every result in a race against the pointscores it belongs to.

    Batched like :func:`recalculate` (C11): the results and current tallies are
    read in a few queries and each pointscore's rows are written back in one
    pass, preserving the accumulate-onto-existing semantics of the old
    per-row ``get_or_create`` + ``add``.
    """

    pointscores = list(race.pointscore_set.all())
    if not pointscores:
        return

    results = list(race.raceresult_set.select_related("race").all())
    if not results:
        return

    field_sizes = _field_sizes([race])
    grades = _current_grades({race.club})
    flags = _promotion_flags(race.club, race.date, {result.rider_id for result in results}, grades)

    rider_ids = {result.rider_id for result in results}
    for pointscore in pointscores:
        existing = {
            tally.rider_id: tally
            for tally in PointscoreTally.objects.filter(pointscore=pointscore, rider_id__in=rider_ids)
        }
        rows: dict[int, _Accumulator] = {
            rider_id: _Accumulator(tally.points, tally.eventcount, json.loads(tally.audit) or [])
            for rider_id, tally in existing.items()
        }

        for result in results:
            points, reason = score(
                pointscore, result, field_sizes.get((race.pk, result.grade), 0), promote=flags[result.rider_id]
            )
            _accrue_tally(rows, result, points, reason)

        for rider_id, row in rows.items():
            tally = existing.get(rider_id)
            if tally is None:
                PointscoreTally.objects.create(
                    rider_id=rider_id,
                    pointscore=pointscore,
                    points=row.points,
                    eventcount=row.eventcount,
                    audit=json.dumps(row.reasons),
                )
            else:
                tally.points = row.points
                tally.eventcount = row.eventcount
                tally.audit = json.dumps(row.reasons)
                tally.save()


@transaction.atomic
def fix_small_races(race: Race) -> None:
    """Fix up small-field races after import, where places did not start at 1.

    Currently has no caller -- it lived on the retired import path -- but it is
    a real domain rule, so it moves here rather than being lost (2.0).
    """

    for grade in ["A", "B", "C", "D", "E", "F"]:
        results = race.raceresult_set.filter(grade=grade, place__gt=0)
        ingrade = race.raceresult_set.filter(grade=grade).count()

        if ingrade < 12:
            # if the smallest place is not 1
            places = [r.place for r in results]
            if places != [] and min(places) > 1:
                fudge = min(places) - 1
                for result in results:
                    result.place -= fudge
                    result.save()
