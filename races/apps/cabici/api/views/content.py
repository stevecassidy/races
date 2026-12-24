"""Content pages and posts for the Astro site (2.5).

Club content is nested under the owning club and addressed by slug:
``/clubs/<club_slug>/pages/<slug>/`` and ``/clubs/<club_slug>/posts/<slug>/``.
Site-wide pages (``club`` null) live at ``/pages/<slug>/``.

Drafts and scheduled content (``published_at`` in the future) are hidden from
the public: they 404 on detail and are absent from lists. Officials of the URL
club, and superusers, see everything so the management app can edit drafts.
"""

from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, viewsets

from races.apps.cabici.api.filters import ContentPageFilter, PostFilter
from races.apps.cabici.api.pagination import StandardResultsSetPagination
from races.apps.cabici.api.permissions import (
    ClubOfficialPermission,
    SuperuserWritePermission,
    user_is_club_official,
)
from races.apps.cabici.api.serializers import (
    ContentPageSerializer,
    ContentPageWriteSerializer,
    PostSerializer,
    PostWriteSerializer,
)
from races.apps.cabici.api.views.base import ClubScopedViewSet, ReadWriteSerializerMixin, read_responses
from races.apps.cabici.models import ContentPage, Post

CONTENT_FILTER_BACKENDS = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]


class ClubContentViewSet(ClubScopedViewSet):
    """Shared behaviour for club-owned content collections."""

    lookup_field = "slug"
    permission_classes = (ClubOfficialPermission,)
    filter_backends = CONTENT_FILTER_BACKENDS
    search_fields = ["title", "content"]

    def scope_by_club(self, queryset, club):
        queryset = queryset.filter(club=club)
        if not user_is_club_official(self.request.user, club):
            queryset = queryset.published()
        return queryset

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if "club" not in context and self.kwargs.get(self.club_slug_url_kwarg):
            context["club"] = self.get_club()
        return context


@read_responses(ContentPageSerializer)
class ContentPageViewSet(ClubContentViewSet):
    queryset = ContentPage.objects.select_related("club").order_by("title", "id")
    read_serializer_class = ContentPageSerializer
    write_serializer_class = ContentPageWriteSerializer
    filterset_class = ContentPageFilter
    ordering_fields = ["title", "published_at", "updated_at"]

    def perform_create(self, serializer):
        serializer.save(club=self.get_club())


@read_responses(PostSerializer)
class PostViewSet(ClubContentViewSet):
    queryset = Post.objects.select_related("club", "author").order_by("-published_at", "-created_at", "-id")
    read_serializer_class = PostSerializer
    write_serializer_class = PostWriteSerializer
    filterset_class = PostFilter
    search_fields = ["title", "excerpt", "content"]
    ordering_fields = ["published_at", "title", "updated_at"]

    def perform_create(self, serializer):
        serializer.save(club=self.get_club(), author=self.request.user)


@read_responses(ContentPageSerializer)
class GlobalContentPageViewSet(ReadWriteSerializerMixin, viewsets.ModelViewSet):
    """Site-wide pages (no owning club); superusers write, drafts hidden from others."""

    queryset = ContentPage.objects.filter(club__isnull=True).order_by("title", "id")
    read_serializer_class = ContentPageSerializer
    write_serializer_class = ContentPageWriteSerializer
    lookup_field = "slug"
    permission_classes = (SuperuserWritePermission,)
    pagination_class = StandardResultsSetPagination
    filter_backends = CONTENT_FILTER_BACKENDS
    filterset_class = ContentPageFilter
    search_fields = ["title", "content"]
    ordering_fields = ["title", "published_at", "updated_at"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if not getattr(self.request.user, "is_superuser", False):
            queryset = queryset.published()
        return queryset

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["club"] = None
        return context
