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

"""Service-layer tests (2.1 C2, 2.6 race-day upload).

These exercise the upload operation directly, without a view, so the domain
logic can be tested on its own terms. The HTTP boundary -- permissions, status
codes, the wire shape -- is covered in testapi.py (legacy) and
test_api_raceday.py (v1 2.6 contract).
"""

import datetime
import json
import os
from unittest import mock

from django.test import TestCase

from races.apps.cabici.models import ClubGrade, Race, RaceResult, Rider
from races.apps.cabici.services.results import (
    ResultUploadError,
    legacy_payload,
    payload_from_validated,
    upload_results,
)


class ResultUploadTests(TestCase):
    fixtures = ["clubs", "courses", "races", "users", "riders"]

    def setUp(self):
        self.race = Race.objects.get(id=1)  # MOV
        with open(os.path.join(os.path.dirname(__file__), "result-upload.json")) as fd:
            self.legacy = json.load(fd)

    def upload_legacy(self):
        """The legacy payload shape, adapted and uploaded."""

        race, payload = legacy_payload(self.legacy["race"], self.legacy)
        return upload_results(race, payload)

    def test_legacy_missing_race_is_rejected(self):
        with self.assertRaises(ResultUploadError):
            legacy_payload(None, {"entries": []})

    def test_legacy_unknown_race_is_rejected(self):
        with self.assertRaises(Race.DoesNotExist):
            legacy_payload(999999, {"entries": []})

    def test_legacy_missing_entry_field_is_rejected(self):
        with self.assertRaises(ResultUploadError):
            legacy_payload(self.race.id, {"entries": [{"grade": "A"}]})

    def test_upload_returns_typed_result(self):
        result = self.upload_legacy()

        self.assertEqual(12, RaceResult.objects.filter(race=self.race).count())
        self.assertEqual(12, result.created)
        self.assertEqual(0, result.deleted)
        self.assertEqual([], result.errors)
        # both temporary ids were created and mapped to real rider ids
        self.assertIn("ID123", result.ridermap)
        self.assertIn("ID2345", result.ridermap)
        self.assertTrue(Rider.objects.filter(id=result.ridermap["ID123"]).exists())
        # the upload stamps the race
        self.race.refresh_from_db()
        self.assertIsNotNone(self.race.results_uploaded_at)

    def test_upload_reports_deleted_on_replacement(self):
        rider = Rider.objects.get(id=2930)
        ClubGrade.objects.create(rider=rider, club=self.race.club, grade="B")
        RaceResult.objects.create(race=self.race, rider=rider, grade="B", usual_grade="B", number=1, place=1)

        result = self.upload_legacy()

        self.assertEqual(1, result.deleted)
        self.assertEqual(12, result.created)

    def test_repeat_upload_does_not_duplicate_new_riders(self):
        first = self.upload_legacy()
        second = self.upload_legacy()

        self.assertEqual(first.ridermap, second.ridermap)
        self.assertEqual(12, RaceResult.objects.filter(race=self.race).count())

    def test_unplaced_entry_stores_null(self):
        """C6: a client's place=0 is stored as NULL, the canonical unplaced value"""

        _, payload = legacy_payload(
            self.race.id,
            {
                "entries": [
                    {"rider": Rider.objects.get(id=2930).id, "grade": "B", "number": "1", "place": 0, "dnf": False}
                ]
            },
        )

        upload_results(self.race, payload)

        self.assertIsNone(RaceResult.objects.get(race=self.race).place)

    def test_dob_sentinel_becomes_null(self):
        """C6: the old 1970-01-01 date-of-birth sentinel is stored as NULL"""

        _, payload = legacy_payload(
            self.race.id,
            {
                "entries": [],
                "riders": [
                    {
                        "id": "ID_NO_DOB",
                        "first_name": "No",
                        "last_name": "Dob",
                        "licenceno": "888",
                        "clubslug": "OGE",
                        "dob": "1970-01-01",
                    }
                ],
            },
        )

        result = upload_results(self.race, payload)

        rider = Rider.objects.get(id=result.ridermap["ID_NO_DOB"])
        self.assertIsNone(rider.year_of_birth)

    def test_unknown_club_falls_back_to_placeholder(self):
        """A club slug we do not know gets the placeholder, not a NULL membership"""

        _, payload = legacy_payload(
            self.race.id,
            {
                "entries": [],
                "riders": [
                    {
                        "id": "ID_UNKNOWN",
                        "first_name": "No",
                        "last_name": "Club",
                        "licenceno": "999",
                        "clubslug": "NOPE",
                        "member_date": "2030-12-31",
                    }
                ],
            },
        )

        result = upload_results(self.race, payload)

        rider = Rider.objects.get(id=result.ridermap["ID_UNKNOWN"])
        self.assertEqual("Unknown", rider.club.slug)
        # Membership.club is required now, so the placeholder is used here too
        self.assertEqual("Unknown", rider.current_membership.club.slug)
        self.assertTrue(any(e["code"] == "unknown_club" for e in result.errors))

    def test_legacy_member_date_becomes_raceday_membership(self):
        """A8: the legacy member_date is a race-day verification, stamped as such"""

        _, payload = legacy_payload(
            self.race.id,
            {
                "entries": [],
                "riders": [
                    {
                        "id": "ID_MEMBER",
                        "first_name": "Mem",
                        "last_name": "Ber",
                        "licenceno": "777",
                        "clubslug": "OGE",
                        "member_date": "2030-12-31",
                    }
                ],
            },
        )

        result = upload_results(self.race, payload)

        rider = Rider.objects.get(id=result.ridermap["ID_MEMBER"])
        membership = rider.current_membership
        self.assertEqual(datetime.date(2030, 12, 31), membership.date)
        self.assertEqual("raceday", membership.source)
        self.assertIsNotNone(membership.last_validated)

    def test_unknown_temporary_rider_is_collected_as_error(self):
        _, payload = legacy_payload(self.race.id, {"entries": [{"rider": "ID_NOPE", "grade": "A", "number": "1"}]})

        result = upload_results(self.race, payload)

        self.assertEqual(0, result.created)
        self.assertEqual(1, len(result.errors))
        self.assertEqual("unknown_temp_id", result.errors[0]["code"])
        self.assertIn("unknown temporary rider ID", result.errors[0]["message"])

    def test_upload_keeps_stored_usual_grade_on_reupload(self):
        """A download/upload round trip preserves grade_change: a rider who
        already had a result keeps the usual_grade stored for this race."""

        rider = Rider.objects.get(id=2930)
        ClubGrade.objects.create(rider=rider, club=self.race.club, grade="C")
        payload = payload_from_validated(
            {"entries": [{"rider": rider.id, "grade": "B", "number": 1, "place": 1, "grade_change": True}]}
        )
        upload_results(self.race, payload)
        self.assertEqual("B", ClubGrade.objects.get(rider=rider, club=self.race.club).grade)

        # re-upload the same result: usual_grade must still be C
        upload_results(self.race, payload)
        result = RaceResult.objects.get(race=self.race, rider=rider)
        self.assertEqual("C", result.usual_grade)
        self.assertEqual("B", result.grade)

    def test_upload_is_atomic(self):
        """A failure part-way through leaves the race untouched"""

        rider_a = Rider.objects.get(id=2930)
        rider_b = Rider.objects.get(id=2931)
        RaceResult.objects.create(race=self.race, rider=rider_a, grade="B", usual_grade="B", number=1, place=1)
        before = list(self.race.raceresult_set.order_by("rider_id").values_list("rider_id", "grade", "number", "place"))

        _, payload = legacy_payload(
            self.race.id,
            {
                "entries": [
                    {"rider": rider_a.id, "grade": "B", "number": "1", "place": 2, "dnf": False},
                    {"rider": rider_b.id, "grade": "B", "number": "2", "place": 1, "dnf": False},
                ]
            },
        )

        with mock.patch("races.apps.cabici.models.RaceResult.save", side_effect=RuntimeError("boom")):
            with self.assertRaises(RuntimeError):
                upload_results(self.race, payload)

        after = list(self.race.raceresult_set.order_by("rider_id").values_list("rider_id", "grade", "number", "place"))
        self.assertEqual(before, after)
