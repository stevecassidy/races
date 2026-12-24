#!/usr/bin/python

from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from races.apps.cabici.models import Club, ClubRole, Race, RaceCourse, Rider


class V1PermissionTests(APITestCase):
    fixtures = ["clubs", "courses", "races", "users", "riders", "clubroles"]

    def setUp(self):
        self.club = Club.objects.get(pk=63)
        self.other_club = Club.objects.exclude(pk=self.club.pk).first()
        self.race = Race.objects.filter(club=self.club).first()

        self.official_user = User.objects.create_user("permission-official", password="test-password")
        self.official_rider = Rider.objects.create(user=self.official_user, club=self.club, official=True)

        self.other_official_user = User.objects.create_user("other-official", password="test-password")
        Rider.objects.create(user=self.other_official_user, club=self.other_club, official=True)

        self.member_user = User.objects.create_user("permission-member", password="test-password")
        Rider.objects.create(user=self.member_user, club=self.club, official=False)

    def test_anonymous_writes_are_rejected(self):
        response = self.client.delete(f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/")

        self.assertEqual(401, response.status_code)

    def test_user_without_rider_cannot_write(self):
        user = User.objects.create_user("permission-no-rider", password="test-password")
        self.client.force_authenticate(user)

        response = self.client.delete(f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/")

        self.assertEqual(403, response.status_code)

    def test_nonofficial_same_club_cannot_write(self):
        self.client.force_authenticate(self.member_user)

        response = self.client.delete(f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/")

        self.assertEqual(403, response.status_code)

    def test_official_of_another_club_cannot_write_owned_object(self):
        self.client.force_authenticate(self.other_official_user)

        response = self.client.delete(f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/")

        self.assertEqual(403, response.status_code)

    def test_official_of_owning_club_can_write_owned_object(self):
        self.client.force_authenticate(self.official_user)

        response = self.client.delete(f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/")

        self.assertEqual(204, response.status_code)

    def test_superuser_can_write_owned_object(self):
        superuser = User.objects.create_superuser("permission-admin", password="test-password")
        self.client.force_authenticate(superuser)

        response = self.client.delete(f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/")

        self.assertEqual(204, response.status_code)

    def test_official_of_any_club_can_write_global_resources(self):
        self.client.force_authenticate(self.other_official_user)

        role = ClubRole.objects.create(name="Permission test role")
        role_response = self.client.delete(f"/api/v1/club-roles/{role.pk}/")
        course = RaceCourse.objects.first()
        course_response = self.client.delete(f"/api/v1/racecourses/{course.pk}/")

        self.assertEqual(204, role_response.status_code)
        self.assertEqual(204, course_response.status_code)

    def test_user_role_create_is_bound_to_owning_club(self):
        role = ClubRole.objects.create(name="User role permission test")
        payload = {"user": self.official_user.pk, "club": self.club.pk, "role": role.pk}

        self.client.force_authenticate(self.other_official_user)
        denied = self.client.post(f"/api/v1/clubs/{self.club.slug}/user-roles/", payload, format="json")
        self.assertEqual(403, denied.status_code)

        self.client.force_authenticate(self.official_user)
        allowed = self.client.post(f"/api/v1/clubs/{self.club.slug}/user-roles/", payload, format="json")
        self.assertEqual(201, allowed.status_code)

    def test_reads_remain_public(self):
        response = self.client.get(f"/api/v1/clubs/{self.club.slug}/races/{self.race.pk}/")

        self.assertEqual(200, response.status_code)
