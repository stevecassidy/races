"""Content pages and posts (2.5): club scoping, draft visibility, write rules."""

import datetime

from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APITestCase

from races.apps.cabici.models import Club, ContentPage, ContentStatus, Post, Rider


class ContentApiTests(APITestCase):
    fixtures = ["clubs"]

    def setUp(self):
        self.club = Club.objects.get(pk=63)  # MOV
        self.other_club = Club.objects.get(pk=64)  # KAT

        self.official = User.objects.create_user(
            "content-official", password="pw", first_name="Olive", last_name="Official"
        )
        Rider.objects.create(user=self.official, club=self.club, official=True)
        self.other_official = User.objects.create_user("content-other-official", password="pw")
        Rider.objects.create(user=self.other_official, club=self.other_club, official=True)
        self.superuser = User.objects.create_superuser("content-admin", password="pw")

        self.page = ContentPage.objects.create(
            club=self.club, slug="about", title="About", content="# About", status=ContentStatus.PUBLISHED
        )
        self.draft_page = ContentPage.objects.create(club=self.club, slug="secret", title="Secret")
        self.other_page = ContentPage.objects.create(
            club=self.other_club, slug="about", title="About KAT", status=ContentStatus.PUBLISHED
        )
        self.global_page = ContentPage.objects.create(
            club=None, slug="privacy", title="Privacy", status=ContentStatus.PUBLISHED
        )
        self.global_draft = ContentPage.objects.create(club=None, slug="terms", title="Terms")

        self.post = Post.objects.create(
            club=self.club,
            slug="season-opener",
            title="Season opener",
            excerpt="It begins",
            status=ContentStatus.PUBLISHED,
            author=self.official,
        )
        self.scheduled_post = Post.objects.create(
            club=self.club,
            slug="coming-soon",
            title="Coming soon",
            status=ContentStatus.PUBLISHED,
            published_at=timezone.now() + datetime.timedelta(days=3),
        )
        self.draft_post = Post.objects.create(club=self.club, slug="draft-news", title="Draft news")

    def pages_url(self, club=None):
        return f"/api/v1/clubs/{(club or self.club).slug}/pages/"

    def posts_url(self, club=None):
        return f"/api/v1/clubs/{(club or self.club).slug}/posts/"

    # -- public reads -------------------------------------------------------

    def test_public_page_list_is_club_scoped_and_hides_drafts(self):
        response = self.client.get(self.pages_url())

        self.assertEqual(200, response.status_code)
        body = response.json()
        self.assertEqual({"count", "next", "previous", "results"}, set(body))
        self.assertEqual(["about"], [page["slug"] for page in body["results"]])
        self.assertEqual(self.club.pk, body["results"][0]["club_id"])
        self.assertEqual("# About", body["results"][0]["content"])

    def test_page_detail_is_addressed_by_slug_within_the_club(self):
        mine = self.client.get(f"{self.pages_url()}about/")
        theirs = self.client.get(f"{self.pages_url(self.other_club)}about/")

        self.assertEqual("About", mine.json()["title"])
        self.assertEqual("About KAT", theirs.json()["title"])

    def test_drafts_and_unknown_clubs_are_not_found_publicly(self):
        for url in (
            f"{self.pages_url()}secret/",
            f"{self.posts_url()}draft-news/",
            f"{self.posts_url()}coming-soon/",
            "/api/v1/pages/terms/",
            "/api/v1/clubs/NOPE/pages/",
            "/api/v1/clubs/NOPE/posts/",
        ):
            with self.subTest(url=url):
                self.assertEqual(404, self.client.get(url).status_code)

    def test_public_post_list_hides_drafts_and_scheduled_posts(self):
        response = self.client.get(self.posts_url())

        self.assertEqual(200, response.status_code)
        results = response.json()["results"]
        self.assertEqual(["season-opener"], [post["slug"] for post in results])
        self.assertEqual("Olive Official", results[0]["author_name"])
        self.assertEqual("It begins", results[0]["excerpt"])
        self.assertIsNotNone(results[0]["published_at"])

    def test_post_list_is_newest_first(self):
        older = Post.objects.create(
            club=self.club,
            slug="older",
            title="Older",
            status=ContentStatus.PUBLISHED,
            published_at=timezone.now() - datetime.timedelta(days=30),
        )

        slugs = [post["slug"] for post in self.client.get(self.posts_url()).json()["results"]]

        self.assertEqual(["season-opener", older.slug], slugs)

    def test_global_pages_exclude_club_pages_and_drafts(self):
        response = self.client.get("/api/v1/pages/")

        self.assertEqual(200, response.status_code)
        self.assertEqual(["privacy"], [page["slug"] for page in response.json()["results"]])
        self.assertIsNone(response.json()["results"][0]["club_id"])
        self.assertEqual(404, self.client.get("/api/v1/pages/about/").status_code)

    # -- privileged reads ---------------------------------------------------

    def test_club_official_sees_own_drafts_only(self):
        self.client.force_authenticate(self.official)
        self.assertEqual(
            {"about", "secret"}, {page["slug"] for page in self.client.get(self.pages_url()).json()["results"]}
        )
        self.assertEqual(200, self.client.get(f"{self.posts_url()}coming-soon/").status_code)

        self.client.force_authenticate(self.other_official)
        self.assertEqual(404, self.client.get(f"{self.pages_url()}secret/").status_code)

    def test_status_filter_lets_editors_list_drafts(self):
        self.client.force_authenticate(self.official)

        response = self.client.get(self.posts_url(), {"status": "draft"})

        self.assertEqual(["draft-news"], [post["slug"] for post in response.json()["results"]])

    def test_superuser_sees_global_drafts(self):
        self.client.force_authenticate(self.superuser)

        self.assertEqual(200, self.client.get("/api/v1/pages/terms/").status_code)

    # -- writes -------------------------------------------------------------

    def test_official_creates_post_with_club_and_author_from_request(self):
        self.client.force_authenticate(self.official)

        response = self.client.post(
            self.posts_url(),
            {"title": "Results are in!", "content": "**Well done**", "status": "published", "excerpt": "Wrap"},
            format="json",
        )

        self.assertEqual(201, response.status_code, response.content)
        body = response.json()
        self.assertEqual("results-are-in", body["slug"])
        self.assertEqual(self.club.pk, body["club_id"])
        self.assertEqual("Olive Official", body["author_name"])
        self.assertIsNotNone(body["published_at"])
        self.assertIn("created_at", body)
        post = Post.objects.get(club=self.club, slug="results-are-in")
        self.assertEqual(self.official, post.author)

    def test_payload_cannot_choose_club_or_author(self):
        self.client.force_authenticate(self.official)

        response = self.client.post(
            self.posts_url(),
            {"title": "Sneaky", "club": self.other_club.pk, "author": self.other_official.pk},
            format="json",
        )

        self.assertEqual(201, response.status_code)
        post = Post.objects.get(slug="sneaky")
        self.assertEqual(self.club, post.club)
        self.assertEqual(self.official, post.author)

    def test_slug_must_be_unique_within_club_only(self):
        self.client.force_authenticate(self.official)

        duplicate = self.client.post(self.pages_url(), {"slug": "about", "title": "Again"}, format="json")
        self.assertEqual(400, duplicate.status_code)
        self.assertIn("slug", duplicate.json())

        # "privacy" exists globally, which does not clash with a club page
        allowed = self.client.post(self.pages_url(), {"slug": "privacy", "title": "Privacy"}, format="json")
        self.assertEqual(201, allowed.status_code, allowed.content)

    def test_update_by_slug_and_publish(self):
        self.client.force_authenticate(self.official)

        response = self.client.patch(f"{self.pages_url()}secret/", {"status": "published"}, format="json")

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual("published", response.json()["status"])
        self.assertIsNotNone(response.json()["published_at"])
        self.client.force_authenticate(None)
        self.assertEqual(200, self.client.get(f"{self.pages_url()}secret/").status_code)

    def test_renaming_slug_to_a_sibling_is_rejected(self):
        self.client.force_authenticate(self.official)

        response = self.client.patch(f"{self.pages_url()}secret/", {"slug": "about"}, format="json")

        self.assertEqual(400, response.status_code)

    def test_anonymous_and_other_club_officials_cannot_write(self):
        payload = {"title": "Nope"}
        self.assertIn(self.client.post(self.posts_url(), payload, format="json").status_code, (401, 403))

        self.client.force_authenticate(self.other_official)
        self.assertEqual(403, self.client.post(self.posts_url(), payload, format="json").status_code)
        self.assertEqual(
            403, self.client.patch(f"{self.posts_url()}season-opener/", payload, format="json").status_code
        )
        self.assertEqual(403, self.client.delete(f"{self.pages_url()}about/").status_code)

    def test_official_can_delete_own_club_content(self):
        self.client.force_authenticate(self.official)

        self.assertEqual(204, self.client.delete(f"{self.posts_url()}season-opener/").status_code)
        self.assertFalse(Post.objects.filter(pk=self.post.pk).exists())

    def test_only_superusers_write_global_pages(self):
        self.client.force_authenticate(self.official)
        self.assertEqual(403, self.client.post("/api/v1/pages/", {"title": "Home"}, format="json").status_code)
        self.assertEqual(403, self.client.delete("/api/v1/pages/privacy/").status_code)

        self.client.force_authenticate(self.superuser)
        created = self.client.post("/api/v1/pages/", {"title": "Home", "status": "published"}, format="json")
        self.assertEqual(201, created.status_code, created.content)
        self.assertIsNone(created.json()["club_id"])
        self.assertTrue(ContentPage.objects.filter(club__isnull=True, slug="home").exists())

        duplicate = self.client.post("/api/v1/pages/", {"slug": "privacy", "title": "Again"}, format="json")
        self.assertEqual(400, duplicate.status_code)

    def test_schema_documents_content_routes(self):
        paths = self.client.get("/api/v1/schema/?format=json").json()["paths"]

        for path in (
            "/api/v1/pages/",
            "/api/v1/pages/{slug}/",
            "/api/v1/clubs/{club_slug}/pages/",
            "/api/v1/clubs/{club_slug}/pages/{slug}/",
            "/api/v1/clubs/{club_slug}/posts/",
            "/api/v1/clubs/{club_slug}/posts/{slug}/",
        ):
            with self.subTest(path=path):
                self.assertIn(path, paths)
        response_ref = paths["/api/v1/clubs/{club_slug}/posts/"]["post"]["responses"]["201"]["content"][
            "application/json"
        ]["schema"]["$ref"]
        self.assertTrue(response_ref.endswith("/Post"), response_ref)
