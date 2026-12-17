#!/usr/bin/python

from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APITestCase

from races.apps.cabici.models import Club, ClubRole, PointScore, Race, Rider, UserRole


class V1ContractTests(APITestCase):
    fixtures = ["clubs", "courses", "races", "users", "riders", "clubroles"]

    def setUp(self):
        self.club = Club.objects.get(pk=63)
        self.official_user = User.objects.create_user("contract-official", password="test-password")
        Rider.objects.create(user=self.official_user, club=self.club, official=True)
        self.client.force_authenticate(self.official_user)

    def test_v1_root_returns_expected_resources(self):
        response = self.client.get("/api/v1/")

        self.assertEqual(200, response.status_code)
        payload = response.json()
        self.assertIn("clubs", payload)
        self.assertIn("club_roles", payload)
        self.assertIn("race_courses", payload)
        self.assertIn("riders", payload)
        self.assertIn("auth_token", payload)
        self.assertIn("auth_refresh", payload)
        self.assertIn("auth_logout", payload)
        self.assertIn("auth_me", payload)
        self.assertIn("auth_register", payload)
        self.assertIn("auth_profile", payload)
        self.assertIn("auth_password_reset", payload)
        self.assertIn("auth_password_reset_confirm", payload)
        self.assertIn("schema", payload)
        # club-owned collections are nested under a club slug, so the root
        # must not advertise global collection endpoints except riders, which
        # is intentionally global for race-day entry lookup
        self.assertNotIn("races", payload)
        self.assertNotIn("pointscores", payload)
        self.assertNotIn("race_results", payload)
        self.assertNotIn("user_roles", payload)

    def test_v1_clubs_endpoint_is_available(self):
        response = self.client.get("/api/v1/clubs/")

        self.assertEqual(200, response.status_code)
        clubs = response.json()
        self.assertGreater(len(clubs), 0)
        self.assertIn("slug", clubs[0])

    def test_riders_endpoint_supports_delta_sync(self):
        """C8: riders carry their delta-sync timestamp and `?changed=` filters on it"""

        rider = Rider.objects.filter(club=self.club).first()
        Rider.objects.filter(pk__lt=rider.pk).update(updated="2020-01-01T00:00:00Z")

        response = self.client.get("/api/v1/riders/")

        self.assertEqual(200, response.status_code)
        riders = response.json()
        self.assertTrue(riders)
        self.assertIn("updated", riders[0])

        # a timestamp just after the fixture default returns only the touched rider
        since = int(timezone.now().timestamp()) - 60
        changed = self.client.get(f"/api/v1/riders/?changed={since}")
        self.assertEqual(200, changed.status_code)
        changed_ids = [entry["id"] for entry in changed.json()]
        self.assertIn(rider.pk, changed_ids)
        self.assertNotIn(rider.pk - 1, changed_ids)

        # a future timestamp returns nothing
        future = self.client.get(f"/api/v1/riders/?changed={int(timezone.now().timestamp()) + 60}")
        self.assertEqual(200, future.status_code)
        self.assertEqual([], future.json())

        # a malformed timestamp is rejected, not a 500
        bad = self.client.get("/api/v1/riders/?changed=not-a-timestamp")
        self.assertEqual(400, bad.status_code)

    def test_races_endpoint_supports_filters(self):
        response = self.client.get(f"/api/v1/clubs/{self.club.slug}/races/?status=d")

        self.assertEqual(200, response.status_code)
        races = response.json()
        self.assertTrue(races)
        self.assertTrue(all(race["status"] == "d" for race in races))

    def test_pointscores_endpoint_exposes_domain_action(self):
        pointscore = PointScore.objects.create(club=self.club, name="Season Points")

        response = self.client.post(f"/api/v1/clubs/{self.club.slug}/pointscores/{pointscore.pk}/recalculate/")

        self.assertEqual(200, response.status_code)
        payload = response.json()
        self.assertEqual(pointscore.pk, payload["pointscore"])
        self.assertEqual("Season Points", payload["name"])
        self.assertIn("tallies", payload)

    def test_racecourses_endpoint_supports_filters(self):
        response = self.client.get("/api/v1/racecourses/?name__icontains=sydney")

        self.assertEqual(200, response.status_code)
        courses = response.json()
        self.assertTrue(courses)
        self.assertTrue(all("sydney" in course["name"].lower() for course in courses))

    def test_race_results_resource_supports_create_and_filters(self):
        race = Race.objects.filter(club=self.club).first()
        rider = Rider.objects.exclude(raceresult__race=race).first()
        self.assertIsNotNone(rider)
        payload = {
            "rider": rider.pk,
            "grade": "C",
            "usual_grade": "C",
            "number": 42,
            "place": 1,
            "dnf": False,
        }

        create = self.client.post(f"/api/v1/clubs/{self.club.slug}/races/{race.pk}/results/", payload, format="json")
        self.assertEqual(201, create.status_code)

        response = self.client.get(f"/api/v1/clubs/{self.club.slug}/races/{race.pk}/results/")
        self.assertEqual(200, response.status_code)
        results = response.json()
        self.assertTrue(results)
        self.assertTrue(all(result["race_id"] == race.pk for result in results))
        self.assertIn("grade_change", results[0])

    def test_user_roles_resource_supports_create_and_filters(self):
        rider = Rider.objects.filter(club=self.club).first()
        role = ClubRole.objects.create(name="Contract test role")
        payload = {
            "user": rider.user_id,
            "role": role.pk,
        }

        create = self.client.post(f"/api/v1/clubs/{self.club.slug}/user-roles/", payload, format="json")
        self.assertEqual(201, create.status_code)
        user_role_id = create.json()["id"]

        response = self.client.get(f"/api/v1/clubs/{self.club.slug}/user-roles/")
        self.assertEqual(200, response.status_code)
        user_roles = response.json()
        self.assertTrue(any(item["id"] == user_role_id for item in user_roles))
        self.assertTrue(any(item["club_id"] == rider.club_id for item in user_roles))

        self.assertTrue(UserRole.objects.filter(pk=user_role_id).exists())

    def test_schema_is_served(self):
        response = self.client.get("/api/v1/schema/", HTTP_ACCEPT="application/json")

        self.assertEqual(200, response.status_code)
        schema = response.json()
        self.assertIn("openapi", schema)
        self.assertIn("components", schema)
        self.assertIn("/api/v1/clubs/", schema["paths"])
        self.assertIn("/api/v1/racecourses/", schema["paths"])
        self.assertIn("/api/v1/clubs/{club_slug}/races/", schema["paths"])
        self.assertIn("/api/v1/clubs/{club_slug}/races/{race_pk}/results/", schema["paths"])
        self.assertIn("/api/v1/clubs/{club_slug}/user-roles/", schema["paths"])
        self.assertIn("/api/v1/clubs/{club_slug}/pointscores/", schema["paths"])
        self.assertIn("/api/v1/auth/token/", schema["paths"])
        self.assertIn("/api/v1/auth/token/refresh/", schema["paths"])
        self.assertIn("/api/v1/auth/logout/", schema["paths"])
        self.assertIn("/api/v1/auth/me/", schema["paths"])
        self.assertIn("/api/v1/auth/register/", schema["paths"])
        self.assertIn("/api/v1/auth/profile/", schema["paths"])
        self.assertIn("/api/v1/auth/password-reset/", schema["paths"])
        self.assertIn("/api/v1/auth/password-reset/confirm/", schema["paths"])
        self.assertNotIn("/api/clubs/", schema["paths"])
        # global rider identity is part of the contract; other club-owned
        # collections remain deliberately non-global
        self.assertNotIn("/api/v1/races/", schema["paths"])
        self.assertIn("/api/v1/riders/", schema["paths"])
        self.assertNotIn("/api/v1/pointscores/", schema["paths"])

        me_security = schema["paths"]["/api/v1/auth/me/"]["get"]["security"]
        self.assertIn("jwtAuth", me_security)
        self.assertIn("tokenAuth", me_security)
        self.assertIn("cookieAuth", me_security)
        self.assertNotIn({}, me_security)

        password_reset_security = schema["paths"]["/api/v1/auth/password-reset/"]["post"].get("security")
        self.assertIsNone(password_reset_security)

        logout_security = schema["paths"]["/api/v1/auth/logout/"]["post"]["security"]
        self.assertIn("jwtAuth", logout_security)
