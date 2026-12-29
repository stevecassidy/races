#!/usr/bin/python

"""HTTP-level tests for the 2.6 race-day contract: upload, download, membership
verification, overwrite semantics and scoping.

Contract: ``docs/api-contract.md`` § Race-day contract.
"""

import datetime
from urllib.parse import quote

from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APITestCase

from races.apps.cabici.models import (
    MEMBERSHIP_CATEGORY_RACE,
    MEMBERSHIP_SOURCE_RACEDAY,
    Club,
    ClubGrade,
    Membership,
    Race,
    RaceResult,
    Rider,
)


class RaceDayContractTests(APITestCase):
    fixtures = ["clubs", "courses", "races", "users", "riders", "clubroles"]

    def setUp(self):
        self.club = Club.objects.get(pk=63)  # MOV
        self.other_club = Club.objects.get(pk=64)  # KAT
        self.race = Race.objects.filter(club=self.club).first()
        self.other_race = Race.objects.filter(club=self.other_club).first()
        self.rider = Rider.objects.filter(club=self.club).first()

        self.official_user = User.objects.create_user("raceday-official", password="test-password")
        Rider.objects.create(user=self.official_user, club=self.club, official=True)

        self.other_official_user = User.objects.create_user("raceday-other-official", password="test-password")
        Rider.objects.create(user=self.other_official_user, club=self.other_club, official=True)

        self.member_user = User.objects.create_user("raceday-member", password="test-password")
        Rider.objects.create(user=self.member_user, club=self.club, official=False)

        self.upload_url = f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/results/upload/"
        self.entries_url = f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/entries/"

    def _payload(self, **overrides):
        payload = {
            "newriders": [
                {
                    "temp_id": "ID1",
                    "first_name": "Sam",
                    "last_name": "Visitor",
                    "licenceno": "999001",
                    "club_slug": self.other_club.slug,
                    "gender": "F",
                    "year_of_birth": 1980,
                    "grade": "C",
                }
            ],
            "updatedriders": [],
            "entries": [
                {"rider": self.rider.pk, "grade": "B", "number": 14, "place": 1, "dnf": False},
                {"rider": "ID1", "grade": "C", "number": 3, "place": None, "dnf": True},
            ],
        }
        payload.update(overrides)
        return payload

    # ---- upload: happy path ----

    def test_upload_replaces_results_and_returns_ridermap(self):
        RaceResult.objects.create(race=self.race, rider=self.rider, grade="B", usual_grade="B", number=99, place=5)
        self.client.force_authenticate(self.official_user)

        response = self.client.post(self.upload_url, self._payload(), format="json")

        self.assertEqual(200, response.status_code)
        body = response.json()
        self.assertEqual(2, body["created"])
        self.assertEqual(1, body["deleted"])
        self.assertEqual(2, body["results_count"])
        self.assertIn("ID1", body["ridermap"])
        self.assertIsNotNone(body["results_uploaded_at"])
        self.assertEqual([], body["errors"])

        new_rider = Rider.objects.get(pk=body["ridermap"]["ID1"])
        self.assertEqual("999001", new_rider.licenceno)
        self.assertEqual(self.other_club, new_rider.club)
        self.assertEqual(1980, new_rider.year_of_birth)
        # grade recorded for the race's club
        self.assertEqual("C", new_rider.grades[self.club.slug])
        # the old result was replaced, not merged
        self.assertFalse(RaceResult.objects.filter(race=self.race, number=99).exists())
        # entry referring to the temp id was resolved through the ridermap
        entry = RaceResult.objects.get(race=self.race, rider=new_rider)
        self.assertTrue(entry.dnf)
        self.assertIsNone(entry.place)

    def test_repeat_upload_is_idempotent_for_new_riders(self):
        """Saving twice (e.g. after a lost response) must not duplicate riders."""

        self.client.force_authenticate(self.official_user)
        first = self.client.post(self.upload_url, self._payload(), format="json")
        second = self.client.post(self.upload_url, self._payload(), format="json")

        self.assertEqual(200, first.status_code)
        self.assertEqual(200, second.status_code)
        self.assertEqual(first.json()["ridermap"], second.json()["ridermap"])
        self.assertEqual(1, Rider.objects.filter(licenceno="999001").count())
        self.assertEqual(2, RaceResult.objects.filter(race=self.race).count())

    def test_upload_grade_change_updates_club_grade(self):
        """A9: grade_change with a different grade re-grades the rider."""

        ClubGrade.objects.create(rider=self.rider, club=self.club, grade="C")
        payload = self._payload(
            entries=[{"rider": self.rider.pk, "grade": "B", "number": 14, "place": 1, "grade_change": True}]
        )
        self.client.force_authenticate(self.official_user)

        response = self.client.post(self.upload_url, payload, format="json")

        self.assertEqual(200, response.status_code)
        self.assertEqual("B", ClubGrade.objects.get(rider=self.rider, club=self.club).grade)
        result = RaceResult.objects.get(race=self.race, rider=self.rider)
        self.assertEqual("C", result.usual_grade)
        self.assertEqual("B", result.grade)

    def test_upload_duplicate_number_is_a_coded_error_not_a_500(self):
        payload = self._payload(
            entries=[
                {"rider": self.rider.pk, "grade": "B", "number": 7, "place": 1},
                {
                    "rider": "ID1",
                    "grade": "B",
                    "number": 7,
                    "place": 2,
                },
            ]
        )
        self.client.force_authenticate(self.official_user)

        response = self.client.post(self.upload_url, payload, format="json")

        self.assertEqual(200, response.status_code)
        body = response.json()
        self.assertEqual(1, body["created"])
        self.assertEqual(1, len(body["errors"]))
        self.assertEqual("duplicate_number", body["errors"][0]["code"])
        self.assertEqual("entries[1]", body["errors"][0]["ref"])

    def test_upload_unknown_temp_id_is_a_coded_error(self):
        payload = self._payload(entries=[{"rider": "ID_NOPE", "grade": "A", "number": 1}])
        self.client.force_authenticate(self.official_user)

        response = self.client.post(self.upload_url, payload, format="json")

        self.assertEqual(200, response.status_code)
        self.assertEqual("unknown_temp_id", response.json()["errors"][0]["code"])

    def test_upload_malformed_payload_is_400_and_changes_nothing(self):
        RaceResult.objects.create(race=self.race, rider=self.rider, grade="B", usual_grade="B", number=99, place=5)
        self.client.force_authenticate(self.official_user)

        bad = self._payload(entries=[{"rider": self.rider.pk, "grade": "B", "place": "not-a-number"}])
        response = self.client.post(self.upload_url, bad, format="json")

        self.assertEqual(400, response.status_code)
        self.assertEqual(1, RaceResult.objects.filter(race=self.race).count())
        self.assertIsNone(Race.objects.get(pk=self.race.pk).results_uploaded_at)

    def test_upload_empty_entries_clears_results(self):
        RaceResult.objects.create(race=self.race, rider=self.rider, grade="B", usual_grade="B", number=99, place=5)
        self.client.force_authenticate(self.official_user)

        response = self.client.post(self.upload_url, {"entries": []}, format="json")

        self.assertEqual(200, response.status_code)
        self.assertEqual(0, RaceResult.objects.filter(race=self.race).count())
        self.assertEqual(1, response.json()["deleted"])

    # ---- upload: membership verification (A8) ----

    def test_upload_records_verified_membership_with_source_and_last_validated(self):
        payload = self._payload(
            newriders=[
                {
                    "temp_id": "ID1",
                    "first_name": "Sam",
                    "last_name": "Visitor",
                    "licenceno": "999001",
                    "club_slug": self.other_club.slug,
                    "membership": {"category": "Race", "date": "2027-12-31"},
                }
            ],
            entries=[],
        )
        self.client.force_authenticate(self.official_user)

        response = self.client.post(self.upload_url, payload, format="json")

        self.assertEqual(200, response.status_code)
        rider = Rider.objects.get(pk=response.json()["ridermap"]["ID1"])
        membership = rider.membership_set.get()
        self.assertEqual(MEMBERSHIP_CATEGORY_RACE, membership.category)
        self.assertEqual(datetime.date(2027, 12, 31), membership.date)
        self.assertEqual(self.other_club, membership.club)  # defaults to the rider's club
        self.assertEqual(MEMBERSHIP_SOURCE_RACEDAY, membership.source)
        self.assertIsNotNone(membership.last_validated)

    def test_upload_membership_updates_same_year_membership(self):
        Membership.objects.create(rider=self.rider, club=self.club, category="Club", date=datetime.date(2027, 1, 1))
        payload = self._payload(
            updatedriders=[
                {
                    "id": self.rider.pk,
                    "membership": {"category": "Race", "date": "2027-06-30", "club_slug": self.club.slug},
                }
            ],
            entries=[],
        )
        self.client.force_authenticate(self.official_user)

        response = self.client.post(self.upload_url, payload, format="json")

        self.assertEqual(200, response.status_code)
        membership = Membership.objects.get(rider=self.rider, club=self.club, date__year=2027)
        self.assertEqual("Race", membership.category)
        self.assertEqual(datetime.date(2027, 6, 30), membership.date)
        self.assertEqual(MEMBERSHIP_SOURCE_RACEDAY, membership.source)
        self.assertEqual(1, Membership.objects.filter(rider=self.rider, club=self.club, date__year=2027).count())

    def test_upload_rejects_unknown_membership_category(self):
        payload = self._payload(
            updatedriders=[{"id": self.rider.pk, "membership": {"category": "Gold", "date": "2027-01-01"}}],
            entries=[],
        )
        self.client.force_authenticate(self.official_user)

        response = self.client.post(self.upload_url, payload, format="json")

        self.assertEqual(400, response.status_code)

    # ---- upload: permissions and scoping ----

    def test_upload_requires_authentication(self):
        response = self.client.post(self.upload_url, self._payload(), format="json")
        self.assertEqual(401, response.status_code)

    def test_upload_requires_official(self):
        self.client.force_authenticate(self.member_user)
        response = self.client.post(self.upload_url, self._payload(), format="json")
        self.assertEqual(403, response.status_code)

    def test_upload_rejects_official_of_another_club(self):
        self.client.force_authenticate(self.other_official_user)
        response = self.client.post(self.upload_url, self._payload(), format="json")
        self.assertEqual(403, response.status_code)

    def test_upload_cross_club_race_is_404(self):
        self.client.force_authenticate(self.other_official_user)
        url = f"/api/v1/clubs/{self.other_club.slug}/races/{self.race.pk}/results/upload/"
        response = self.client.post(url, self._payload(), format="json")
        self.assertEqual(404, response.status_code)

    def test_upload_unknown_club_is_404(self):
        self.client.force_authenticate(self.official_user)
        url = f"/api/v1/clubs/NOPE/races/{self.race.pk}/results/upload/"
        response = self.client.post(url, self._payload(), format="json")
        self.assertEqual(404, response.status_code)

    # ---- download ----

    def test_entries_download_shape(self):
        ClubGrade.objects.create(rider=self.rider, club=self.club, grade="C")
        self.client.force_authenticate(self.official_user)
        self.client.post(
            self.upload_url,
            self._payload(
                entries=[
                    {"rider": self.rider.pk, "grade": "B", "number": 14, "place": 1, "grade_change": True},
                    {"rider": "ID1", "grade": "C", "number": 3, "place": None, "dnf": True},
                ]
            ),
            format="json",
        )

        response = self.client.get(self.entries_url)

        self.assertEqual(200, response.status_code)
        body = response.json()
        self.assertEqual(self.race.pk, body["race_id"])
        self.assertEqual(2, body["results_count"])
        self.assertIsNotNone(body["results_uploaded_at"])
        entries = {e["rider_id"]: e for e in body["entries"]}
        rider_entry = entries[self.rider.pk]
        self.assertEqual("B", rider_entry["grade"])
        self.assertEqual("C", rider_entry["usual_grade"])
        self.assertTrue(rider_entry["grade_change"])  # derived, survives a round trip
        self.assertEqual(14, rider_entry["number"])
        self.assertEqual(1, rider_entry["place"])
        self.assertEqual(self.rider.club.slug, rider_entry["club_slug"])
        self.assertEqual(str(self.rider), rider_entry["rider_name"])
        new_entry = entries[Rider.objects.get(licenceno="999001").pk]
        self.assertIsNone(new_entry["place"])
        self.assertTrue(new_entry["dnf"])
        self.assertFalse(new_entry["grade_change"])

    def test_entries_download_is_public_and_scoped(self):
        response = self.client.get(self.entries_url)
        self.assertEqual(200, response.status_code)
        self.assertEqual([], response.json()["entries"])
        self.assertIsNone(response.json()["results_uploaded_at"])

        cross = self.client.get(f"/api/v1/clubs/{self.other_club.slug}/races/{self.race.pk}/entries/")
        self.assertEqual(404, cross.status_code)

    def test_download_upload_round_trip_preserves_grade_change(self):
        ClubGrade.objects.create(rider=self.rider, club=self.club, grade="C")
        self.client.force_authenticate(self.official_user)
        self.client.post(
            self.upload_url,
            self._payload(
                entries=[{"rider": self.rider.pk, "grade": "B", "number": 14, "place": 1, "grade_change": True}]
            ),
            format="json",
        )

        downloaded = self.client.get(self.entries_url).json()["entries"]
        # re-upload exactly what was downloaded (rider ids, not temp ids)
        self.client.post(
            self.upload_url,
            {"entries": [{**e, "rider": e["rider_id"]} for e in downloaded]},
            format="json",
        )

        result = RaceResult.objects.get(race=self.race, rider=self.rider)
        self.assertEqual("B", result.grade)
        self.assertEqual("C", result.usual_grade)
        again = self.client.get(self.entries_url).json()["entries"][0]
        self.assertTrue(again["grade_change"])

    def test_results_uploaded_at_set_on_upload(self):
        self.assertIsNone(self.race.results_uploaded_at)
        self.client.force_authenticate(self.official_user)
        self.client.post(self.upload_url, self._payload(), format="json")
        self.race.refresh_from_db()
        self.assertIsNotNone(self.race.results_uploaded_at)
        self.assertLessEqual(self.race.results_uploaded_at, timezone.now())


class RiderSyncTests(APITestCase):
    """GET /api/v1/riders/sync/ — the 2.6 delta-sync feed."""

    fixtures = ["clubs", "courses", "races", "users", "riders", "membership", "clubroles", "clubgrades"]

    def setUp(self):
        self.club = Club.objects.get(pk=63)
        self.other_club = Club.objects.get(pk=64)
        self.official_user = User.objects.create_user("sync-official", password="test-password")
        Rider.objects.create(user=self.official_user, club=self.club, official=True)
        self.member_user = User.objects.create_user("sync-member", password="test-password")
        Rider.objects.create(user=self.member_user, club=self.club, official=False)
        self.url = "/api/v1/riders/sync/"

    def test_sync_requires_authentication(self):
        response = self.client.get(self.url)
        self.assertEqual(401, response.status_code)

    def test_sync_requires_official(self):
        self.client.force_authenticate(self.member_user)
        response = self.client.get(self.url)
        self.assertEqual(403, response.status_code)

    def test_full_load_returns_every_rider_in_race_day_shape(self):
        self.client.force_authenticate(self.official_user)
        response = self.client.get(f"{self.url}?page_size=1000")

        self.assertEqual(200, response.status_code)
        body = response.json()
        self.assertIn("server_time", body)
        self.assertIsNone(body["next"])
        self.assertEqual([], body["deleted"])
        self.assertEqual(Rider.objects.count(), len(body["results"]))

        rider = Rider.objects.select_related("user", "club").prefetch_related("clubgrade_set__club").first()
        entry = next(e for e in body["results"] if e["id"] == rider.pk)
        self.assertEqual(rider.user.first_name, entry["first_name"])
        self.assertEqual(rider.user.last_name, entry["last_name"])
        self.assertEqual(rider.club.slug, entry["club_slug"])
        self.assertEqual(rider.licenceno, entry["licenceno"])
        self.assertEqual({cg.club.slug: cg.grade for cg in rider.clubgrade_set.all()}, entry["grades"])
        self.assertIn("updated", entry)
        membership = rider.current_membership
        if membership is None:
            self.assertIsNone(entry["membership"])
        else:
            self.assertEqual(membership.category, entry["membership"]["category"])
            self.assertEqual(membership.club.slug, entry["membership"]["club_slug"])
            self.assertEqual(membership.allows_racing, entry["membership"]["allows_racing"])
            self.assertEqual(membership.source, entry["membership"]["source"])

    def test_delta_returns_only_changed_riders(self):
        from django.utils import timezone as tz

        rider = Rider.objects.filter(club=self.club).exclude(user=self.official_user).first()
        Rider.objects.exclude(pk=rider.pk).update(updated="2020-01-01T00:00:00Z")
        rider.updated = tz.now()
        rider.save()

        self.client.force_authenticate(self.official_user)
        since = quote((tz.now() - datetime.timedelta(minutes=1)).isoformat())
        response = self.client.get(f"{self.url}?updated_after={since}")

        self.assertEqual(200, response.status_code)
        ids = [e["id"] for e in response.json()["results"]]
        self.assertIn(rider.pk, ids)
        self.assertNotIn(rider.pk - 1, ids) if rider.pk > 1 else None

    def test_cursor_pagination_is_stable_when_a_rider_changes_mid_sync(self):
        """A rider edited during the sync must not be skipped or repeated."""

        from django.utils import timezone as tz

        self.client.force_authenticate(self.official_user)
        seen = []
        url = f"{self.url}?page_size=5"
        pages = 0
        while url:
            response = self.client.get(url)
            self.assertEqual(200, response.status_code)
            body = response.json()
            seen.extend(e["id"] for e in body["results"])
            if pages == 0 and body["next"]:
                # simulate a mid-sync edit: bump the last rider of page one; it
                # may reappear later (merge by id makes that harmless) but no
                # rider may be skipped
                last = Rider.objects.get(pk=body["results"][-1]["id"])
                Rider.objects.filter(pk=last.pk).update(updated=tz.now())
            url = body["next"]
            pages += 1
            self.assertLess(pages, 100)

        self.assertEqual(set(Rider.objects.values_list("pk", flat=True)), set(seen))

    def test_delta_reports_deleted_riders_as_tombstones(self):
        from django.utils import timezone as tz

        rider = Rider.objects.filter(club=self.club).exclude(user=self.official_user).first()
        rider_id = rider.pk
        since = quote((tz.now() - datetime.timedelta(minutes=1)).isoformat())

        self.client.force_authenticate(self.official_user)
        # sanity: not yet reported
        body = self.client.get(f"{self.url}?updated_after={since}").json()
        self.assertNotIn(rider_id, [d["id"] for d in body["deleted"]])

        rider.delete()  # fires the post_delete signal

        body = self.client.get(f"{self.url}?updated_after={since}").json()
        deleted = {d["id"]: d for d in body["deleted"]}
        self.assertIn(rider_id, deleted)
        self.assertIsNone(deleted[rider_id]["replaced_by"])
        # and the rider is gone from the delta results
        self.assertNotIn(rider_id, [e["id"] for e in body["results"]])

    def test_delta_reports_merged_rider_with_replaced_by(self):
        from django.utils import timezone as tz

        keeper = Rider.objects.filter(club=self.club).exclude(user=self.official_user).first()
        gone = Rider.objects.filter(club=self.other_club).exclude(user=self.official_user).first()
        since = quote((tz.now() - datetime.timedelta(minutes=1)).isoformat())

        from races.apps.cabici.models import RiderTombstone

        gone_id = gone.pk
        RiderTombstone.objects.create(rider_id=gone_id, replaced_by=keeper, deleted_at=tz.now())
        gone.delete()  # signal keeps the replaced_by set by the merge

        self.client.force_authenticate(self.official_user)
        body = self.client.get(f"{self.url}?updated_after={since}").json()
        deleted = {d["id"]: d for d in body["deleted"]}
        self.assertEqual(keeper.pk, deleted[gone_id]["replaced_by"])

    def test_updated_after_older_than_retention_is_410(self):
        self.client.force_authenticate(self.official_user)
        old = quote((timezone.now() - datetime.timedelta(days=401)).isoformat())
        response = self.client.get(f"{self.url}?updated_after={old}")
        self.assertEqual(410, response.status_code)

    def test_updated_after_malformed_or_naive_is_400(self):
        self.client.force_authenticate(self.official_user)
        for bad in ("not-a-date", "2026-12-20T10:00:00"):  # naive: no timezone
            with self.subTest(bad=bad):
                response = self.client.get(f"{self.url}?updated_after={bad}")
                self.assertEqual(400, response.status_code)

    def test_bad_cursor_is_400(self):
        self.client.force_authenticate(self.official_user)
        response = self.client.get(f"{self.url}?cursor=%%%not-base64%%%")
        self.assertEqual(400, response.status_code)
