#!/usr/bin/python

"""Cross-club isolation tests for the club-prefixed v1 routes.

The URL club is the tenant boundary: an unknown club slug is a 404, an object
id belonging to another club is a 404 (not cross-club data), and creates take
their owning club from the URL, never from the payload.
"""

from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from races.apps.cabici.models import Club, ClubRole, Race, RaceResult, Rider


class ClubScopingTests(APITestCase):
    fixtures = ["clubs", "courses", "races", "users", "riders", "clubroles"]

    def setUp(self):
        self.club = Club.objects.get(pk=63)  # MOV
        self.other_club = Club.objects.get(pk=64)  # KAT
        self.race = Race.objects.filter(club=self.club).first()
        self.other_race = Race.objects.filter(club=self.other_club).first()

        self.official_user = User.objects.create_user("scoping-official", password="test-password")
        Rider.objects.create(user=self.official_user, club=self.club, official=True)

        self.other_official_user = User.objects.create_user("scoping-other-official", password="test-password")
        Rider.objects.create(user=self.other_official_user, club=self.other_club, official=True)

    def test_club_detail_is_addressed_by_slug(self):
        response = self.client.get(f"/api/v1/clubs/{self.club.slug}/")

        self.assertEqual(200, response.status_code)
        self.assertEqual(self.club.slug, response.json()["slug"])

        missing = self.client.get(f"/api/v1/clubs/{self.club.pk}/")
        self.assertEqual(404, missing.status_code)

    def test_unknown_club_slug_is_not_found(self):
        for url in ("/api/v1/clubs/NOPE/races/", "/api/v1/clubs/NOPE/riders/", "/api/v1/clubs/NOPE/pointscores/"):
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(404, response.status_code)

    def test_cross_club_object_id_is_not_found(self):
        response = self.client.get(f"/api/v1/clubs/{self.other_club.slug}/races/{self.race.pk}/")

        self.assertEqual(404, response.status_code)

    def test_list_only_contains_owning_club_objects(self):
        response = self.client.get(f"/api/v1/clubs/{self.other_club.slug}/races/")

        self.assertEqual(200, response.status_code)
        races = response.json()
        self.assertTrue(races)
        self.assertTrue(all(race["club_id"] == self.other_club.pk for race in races))

    def test_race_results_are_nested_under_the_owning_race(self):
        rider = Rider.objects.filter(club=self.club).first()
        payload = {"rider": rider.pk, "grade": "C", "usual_grade": "C", "number": 7, "place": 1, "dnf": False}

        self.client.force_authenticate(self.official_user)
        create = self.client.post(
            f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/results/", payload, format="json"
        )
        self.assertEqual(201, create.status_code)
        self.assertEqual(self.race.pk, create.json()["race_id"])

        listing = self.client.get(f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/results/")
        self.assertEqual(200, listing.status_code)
        self.assertTrue(listing.json())

        # the race cannot be moved to another club's race via the payload
        payload["race"] = self.other_race.pk
        moved = self.client.post(
            f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/results/", payload, format="json"
        )
        self.assertEqual(400, moved.status_code)

        # an unknown race under a known club is a 404
        unknown = self.client.get(f"/api/v1/clubs/{self.club.slug}/races/{self.other_race.pk}/results/")
        self.assertEqual(404, unknown.status_code)

    def test_user_role_create_takes_club_from_url(self):
        role = ClubRole.objects.create(name="Scoping test role")

        self.client.force_authenticate(self.official_user)
        create = self.client.post(
            f"/api/v1/clubs/{self.club.slug}/user-roles/",
            {"user": self.official_user.pk, "role": role.pk},
            format="json",
        )
        self.assertEqual(201, create.status_code)
        self.assertEqual(self.club.pk, create.json()["club_id"])

        # a payload club that disagrees with the URL is rejected
        mismatch = self.client.post(
            f"/api/v1/clubs/{self.club.slug}/user-roles/",
            {"user": self.official_user.pk, "club": self.other_club.pk, "role": role.pk},
            format="json",
        )
        self.assertEqual(400, mismatch.status_code)

    def test_official_of_another_club_cannot_create_in_url_club(self):
        role = ClubRole.objects.create(name="Scoping cross-club role")

        self.client.force_authenticate(self.other_official_user)
        denied = self.client.post(
            f"/api/v1/clubs/{self.club.slug}/user-roles/",
            {"user": self.official_user.pk, "role": role.pk},
            format="json",
        )
        self.assertEqual(403, denied.status_code)

    def test_riders_list_scope_selects_the_roster(self):
        """?scope=raced is the race-day entry roster; default is membership."""

        member = Rider.objects.filter(club=self.club).first()
        visitor_user = User.objects.create_user("scoping-visitor", password="test-password")
        visitor = Rider.objects.create(user=visitor_user, club=self.other_club)
        RaceResult.objects.create(race=self.race, rider=visitor, grade="C", usual_grade="C", number=99)
        RaceResult.objects.create(race=self.race, rider=member, grade="B", usual_grade="B", number=7)

        default = self.client.get(f"/api/v1/clubs/{self.club.slug}/riders/")
        self.assertEqual(200, default.status_code)
        default_ids = [rider["id"] for rider in default.json()]
        self.assertIn(member.pk, default_ids)
        self.assertNotIn(visitor.pk, default_ids)

        members = self.client.get(f"/api/v1/clubs/{self.club.slug}/riders/?scope=members")
        self.assertEqual(default_ids, [rider["id"] for rider in members.json()])

        raced = self.client.get(f"/api/v1/clubs/{self.club.slug}/riders/?scope=raced")
        self.assertEqual(200, raced.status_code)
        raced_ids = [rider["id"] for rider in raced.json()]
        self.assertIn(visitor.pk, raced_ids)
        self.assertIn(member.pk, raced_ids)

        # scope widens the list join only: detail and write URLs stay
        # membership-scoped, and the selector itself is rejected there
        detail = self.client.get(f"/api/v1/clubs/{self.club.slug}/riders/{visitor.pk}/?scope=raced")
        self.assertEqual(400, detail.status_code)

        self.client.force_authenticate(self.official_user)
        create = self.client.post(
            f"/api/v1/clubs/{self.club.slug}/riders/?scope=raced",
            {"user": visitor_user.pk, "grade": "C"},
            format="json",
        )
        self.assertEqual(400, create.status_code)

        bogus = self.client.get(f"/api/v1/clubs/{self.club.slug}/riders/?scope=bogus")
        self.assertEqual(400, bogus.status_code)

    def test_pointscore_create_takes_club_from_url(self):
        self.client.force_authenticate(self.official_user)

        create = self.client.post(f"/api/v1/clubs/{self.club.slug}/pointscores/", {"name": "Winter"}, format="json")
        self.assertEqual(201, create.status_code)
        self.assertEqual(self.club.pk, create.json()["club_id"])

        self.client.force_authenticate(self.other_official_user)
        denied = self.client.post(f"/api/v1/clubs/{self.club.slug}/pointscores/", {"name": "Not ours"}, format="json")
        self.assertEqual(403, denied.status_code)
