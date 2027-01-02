"""Member portal endpoint tests: /api/v1/me/ and /api/v1/me/results/ (2.2)."""

from datetime import date

from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from races.apps.cabici.models import Club, Race, RaceCourse, RaceResult, Rider


class MemberEndpointTests(APITestCase):
    fixtures = ["clubs", "courses"]

    def setUp(self):
        self.password = "member-password-123"
        self.club = Club.objects.get(pk=63)  # MOV
        self.course = RaceCourse.objects.first()

        self.user = User.objects.create_user(
            username="member",
            password=self.password,
            email="member@example.com",
            first_name="Mem",
            last_name="Ber",
        )
        self.rider = Rider.objects.create(user=self.user, club=self.club, official=False)

        self.other_user = User.objects.create_user(username="other", password=self.password)
        self.other_rider = Rider.objects.create(user=self.other_user, club=self.club, official=False)

        self.no_rider_user = User.objects.create_user(username="no-rider", password=self.password)

        self.race_old = Race.objects.create(
            title="Old Race",
            date=date(2026, 1, 10),
            club=self.club,
            location=self.course,
            signontime="08:00",
            starttime="9am",
        )
        self.race_new = Race.objects.create(
            title="New Race",
            date=date(2026, 2, 20),
            club=self.club,
            location=self.course,
            signontime="08:00",
            starttime="9am",
        )
        RaceResult.objects.create(
            race=self.race_old, rider=self.rider, grade="B", usual_grade="C", number=5, place=2, dnf=False
        )
        RaceResult.objects.create(
            race=self.race_new, rider=self.rider, grade="A", usual_grade="A", number=7, place=None, dnf=True
        )
        RaceResult.objects.create(
            race=self.race_new, rider=self.other_rider, grade="A", usual_grade="A", number=9, place=1, dnf=False
        )

    def _access(self, username):
        response = self.client.post(
            "/api/v1/auth/token/",
            {"username": username, "password": self.password},
            format="json",
        )
        self.assertEqual(200, response.status_code)
        return response.json()["access"]

    def _get(self, url, access):
        return self.client.get(url, HTTP_AUTHORIZATION=f"Bearer {access}")

    def test_me_requires_authentication(self):
        self.assertEqual(401, self.client.get("/api/v1/me/").status_code)

    def test_me_get_matches_auth_me_shape(self):
        access = self._access("member")
        me = self._get("/api/v1/me/", access)
        auth_me = self._get("/api/v1/auth/me/", access)
        self.assertEqual(200, me.status_code)
        self.assertEqual(auth_me.json(), me.json())
        body = me.json()
        self.assertEqual(self.user.id, body["id"])
        self.assertEqual(self.rider.id, body["rider_id"])
        self.assertEqual(self.club.id, body["club_id"])
        self.assertFalse(body["official"])

    def test_me_patch_updates_profile(self):
        access = self._access("member")
        response = self.client.patch(
            "/api/v1/me/",
            {"first_name": "Updated", "email": "updated@example.com"},
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {access}",
        )
        self.assertEqual(200, response.status_code)
        body = response.json()
        self.assertEqual("Updated", body["first_name"])
        self.assertEqual("updated@example.com", body["email"])
        self.user.refresh_from_db()
        self.assertEqual("Updated", self.user.first_name)

    def test_me_handles_user_without_rider(self):
        access = self._access("no-rider")
        response = self._get("/api/v1/me/", access)
        self.assertEqual(200, response.status_code)
        body = response.json()
        self.assertIsNone(body["rider_id"])
        self.assertIsNone(body["club_id"])
        self.assertFalse(body["official"])

    def test_me_results_requires_authentication(self):
        self.assertEqual(401, self.client.get("/api/v1/me/results/").status_code)

    def test_me_results_scoped_to_own_rider(self):
        access = self._access("member")
        response = self._get("/api/v1/me/results/", access)
        self.assertEqual(200, response.status_code)
        body = response.json()
        self.assertEqual(2, body["count"])
        self.assertIn("next", body)
        self.assertIn("previous", body)
        rider_ids = {row["id"] for row in body["results"]}
        self.assertEqual(
            {
                RaceResult.objects.get(race=self.race_old, rider=self.rider).id,
                RaceResult.objects.get(race=self.race_new, rider=self.rider).id,
            },
            rider_ids,
        )
        # newest race first, with race context attached
        self.assertEqual("New Race", body["results"][0]["race_title"])
        self.assertEqual("2026-02-20", body["results"][0]["race_date"])
        self.assertEqual(self.club.slug, body["results"][0]["club_slug"])
        self.assertTrue(body["results"][1]["grade_change"])  # B vs usual C
        self.assertFalse(body["results"][0]["grade_change"])  # A vs usual A

    def test_me_results_user_without_rider_gets_empty_list(self):
        access = self._access("no-rider")
        response = self._get("/api/v1/me/results/", access)
        self.assertEqual(200, response.status_code)
        self.assertEqual(0, response.json()["count"])
        self.assertEqual([], response.json()["results"])
