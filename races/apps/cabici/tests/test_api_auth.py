#!/usr/bin/python

from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.test import override_settings
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework.test import APIClient, APITestCase

from races.apps.cabici.models import Club, Rider


class V1AuthTests(APITestCase):
    fixtures = ["clubs"]

    def setUp(self):
        self.password = "test-password-123"
        self.user = User.objects.create_user(
            username="auth-user",
            password=self.password,
            email="auth-user@example.com",
            first_name="Auth",
            last_name="User",
        )
        club = Club.objects.first()
        self.rider = Rider.objects.create(user=self.user, club=club, official=True)

        self.user_without_rider = User.objects.create_user(
            username="no-rider-user",
            password=self.password,
            email="no-rider@example.com",
        )

    def _login(self, username, client=None):
        api_client = client or self.client
        response = api_client.post(
            "/api/v1/auth/token/",
            {"username": username, "password": self.password},
            format="json",
        )
        self.assertEqual(200, response.status_code)
        payload = response.json()
        self.assertIn("access", payload)
        self.assertNotIn("refresh", payload)
        return payload["access"], response

    def test_register_creates_user_and_rider(self):
        payload = {
            "username": "new-user",
            "email": "new-user@example.com",
            "password": "new-user-password-123",
            "first_name": "New",
            "last_name": "User",
        }
        response = self.client.post("/api/v1/auth/register/", payload, format="json")

        self.assertEqual(201, response.status_code)
        body = response.json()
        self.assertEqual("new-user", body["username"])
        created_user = User.objects.get(username="new-user")
        self.assertTrue(Rider.objects.filter(user=created_user).exists())

    def test_register_rejects_duplicate_username(self):
        payload = {
            "username": "auth-user",
            "email": "duplicate@example.com",
            "password": "duplicate-user-password-123",
        }
        response = self.client.post("/api/v1/auth/register/", payload, format="json")
        self.assertEqual(400, response.status_code)

    def test_profile_requires_authentication(self):
        response = self.client.get("/api/v1/auth/profile/")
        self.assertEqual(401, response.status_code)

    def test_profile_get_and_patch(self):
        access, _ = self._login("auth-user")
        headers = {"HTTP_AUTHORIZATION": f"Bearer {access}"}

        get_response = self.client.get("/api/v1/auth/profile/", **headers)
        self.assertEqual(200, get_response.status_code)
        self.assertEqual("auth-user", get_response.json()["username"])

        patch_response = self.client.patch(
            "/api/v1/auth/profile/",
            {"first_name": "Updated", "last_name": "Name"},
            format="json",
            **headers,
        )
        self.assertEqual(200, patch_response.status_code)
        updated = patch_response.json()
        self.assertEqual("Updated", updated["first_name"])
        self.assertEqual("Name", updated["last_name"])

    def test_token_obtain_and_refresh_endpoints(self):
        access, login_response = self._login("auth-user")
        self.assertTrue(access)
        self.assertIn("api_refresh_token", login_response.cookies)
        self.assertIn("csrftoken", login_response.cookies)

        refresh_response = self.client.post("/api/v1/auth/token/refresh/", format="json")
        self.assertEqual(200, refresh_response.status_code)
        refreshed = refresh_response.json()
        self.assertIn("access", refreshed)
        self.assertNotIn("refresh", refreshed)
        self.assertIn("api_refresh_token", refresh_response.cookies)

    def test_refresh_requires_csrf_when_using_cookie(self):
        secure_client = APIClient(enforce_csrf_checks=True)
        access, login_response = self._login("auth-user", client=secure_client)
        self.assertTrue(access)
        csrf_token = login_response.cookies["csrftoken"].value

        failed = secure_client.post("/api/v1/auth/token/refresh/", format="json")
        self.assertEqual(403, failed.status_code)

        ok = secure_client.post("/api/v1/auth/token/refresh/", format="json", HTTP_X_CSRFTOKEN=csrf_token)
        self.assertEqual(200, ok.status_code)

    def test_token_obtain_rejects_invalid_credentials(self):
        response = self.client.post(
            "/api/v1/auth/token/",
            {"username": "auth-user", "password": "wrong-password"},
            format="json",
        )
        self.assertEqual(401, response.status_code)

    def test_auth_me_requires_authentication(self):
        response = self.client.get("/api/v1/auth/me/")
        self.assertEqual(401, response.status_code)

    def test_auth_me_returns_user_and_rider_fields(self):
        access, _ = self._login("auth-user")
        response = self.client.get("/api/v1/auth/me/", HTTP_AUTHORIZATION=f"Bearer {access}")

        self.assertEqual(200, response.status_code)
        payload = response.json()
        self.assertEqual(self.user.id, payload["id"])
        self.assertEqual("auth-user", payload["username"])
        self.assertEqual(self.rider.id, payload["rider_id"])
        self.assertEqual(self.rider.club_id, payload["club_id"])
        self.assertTrue(payload["official"])

    def test_auth_me_handles_user_without_rider(self):
        access, _ = self._login("no-rider-user")
        response = self.client.get("/api/v1/auth/me/", HTTP_AUTHORIZATION=f"Bearer {access}")

        self.assertEqual(200, response.status_code)
        payload = response.json()
        self.assertEqual(self.user_without_rider.id, payload["id"])
        self.assertIsNone(payload["rider_id"])
        self.assertIsNone(payload["club_id"])
        self.assertFalse(payload["official"])

    def test_password_reset_request_unknown_email_returns_neutral_200(self):
        # Enumeration-safe: identical 200 and message for known and unknown
        # emails; no mail is sent for an unknown address.
        response = self.client.post(
            "/api/v1/auth/password-reset/",
            {"email": "missing@example.com"},
            format="json",
        )
        self.assertEqual(200, response.status_code)
        self.assertEqual("If this email exists, a reset email has been sent.", response.json()["detail"])
        self.assertEqual(0, len(mail.outbox))

    def test_password_reset_request_known_email_returns_same_neutral_200(self):
        response = self.client.post(
            "/api/v1/auth/password-reset/",
            {"email": "auth-user@example.com"},
            format="json",
        )
        self.assertEqual(200, response.status_code)
        self.assertEqual("If this email exists, a reset email has been sent.", response.json()["detail"])
        self.assertEqual(1, len(mail.outbox))

    def test_password_reset_request_sends_email_with_spa_link(self):
        response = self.client.post(
            "/api/v1/auth/password-reset/",
            {"email": "auth-user@example.com"},
            format="json",
        )
        self.assertEqual(200, response.status_code)
        self.assertEqual(1, len(mail.outbox))
        body = mail.outbox[0].body
        self.assertIn("/reset-password/", body)
        # the link in the email carries a uid/token pair that actually validates
        marker = "/reset-password/"
        tail = body.split(marker, 1)[1]
        uid, token = tail.split("/", 2)[:2]
        user = User.objects.get(pk=force_str(urlsafe_base64_decode(uid)))
        self.assertTrue(default_token_generator.check_token(user, token))

    @override_settings(FRONTEND_BASE_URL="https://manage.example.com")
    def test_password_reset_email_uses_frontend_base_url(self):
        self.client.post(
            "/api/v1/auth/password-reset/",
            {"email": "auth-user@example.com"},
            format="json",
        )
        self.assertEqual(1, len(mail.outbox))
        self.assertIn("https://manage.example.com/reset-password/", mail.outbox[0].body)

    def test_password_reset_confirm_rejects_invalid_token(self):
        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        response = self.client.post(
            "/api/v1/auth/password-reset/confirm/",
            {"uid": uid, "token": "invalid-token", "new_password": "new-password-123"},
            format="json",
        )
        self.assertEqual(400, response.status_code)

    def test_password_reset_confirm_changes_password(self):
        old_password = self.password
        new_password = "changed-password-123"
        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)

        response = self.client.post(
            "/api/v1/auth/password-reset/confirm/",
            {"uid": uid, "token": token, "new_password": new_password},
            format="json",
        )
        self.assertEqual(200, response.status_code)

        old_login = self.client.post(
            "/api/v1/auth/token/",
            {"username": "auth-user", "password": old_password},
            format="json",
        )
        self.assertEqual(401, old_login.status_code)

        new_login = self.client.post(
            "/api/v1/auth/token/",
            {"username": "auth-user", "password": new_password},
            format="json",
        )
        self.assertEqual(200, new_login.status_code)

    def test_logout_blacklists_refresh_token(self):
        access, login_response = self._login("auth-user")
        csrf_token = login_response.cookies["csrftoken"].value

        logout_response = self.client.post(
            "/api/v1/auth/logout/",
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {access}",
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(200, logout_response.status_code)

        refresh_response = self.client.post(
            "/api/v1/auth/token/refresh/",
            format="json",
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(400, refresh_response.status_code)


class AllauthSpaLinkTests(APITestCase):
    """allauth emails must link into the apps/manage SPA routes, not /accounts/."""

    @override_settings(FRONTEND_BASE_URL="https://manage.example.com")
    def test_reset_password_from_key_url_points_into_spa(self):
        from allauth.account.adapter import get_adapter

        adapter = get_adapter()
        self.assertEqual(
            "https://manage.example.com/reset-password/somekey/",
            adapter.get_reset_password_from_key_url("somekey"),
        )

    @override_settings(FRONTEND_BASE_URL="https://manage.example.com")
    def test_email_confirmation_url_points_into_spa(self):
        from types import SimpleNamespace

        from allauth.account.adapter import get_adapter

        adapter = get_adapter()
        confirmation = SimpleNamespace(key="confirmkey")
        self.assertEqual(
            "https://manage.example.com/confirm-email/confirmkey/",
            adapter.get_email_confirmation_url(None, confirmation),
        )

    def test_same_origin_fallback_uses_request_host(self):
        from allauth.account.adapter import get_adapter
        from allauth.core.context import request_context
        from allauth.utils import build_absolute_uri

        request = self.client.get("/api/v1/").wsgi_request
        expected_base = build_absolute_uri(request, "/").rstrip("/")
        with request_context(request):
            adapter = get_adapter()
            self.assertEqual(
                f"{expected_base}/reset-password/abc/",
                adapter.get_reset_password_from_key_url("abc"),
            )
