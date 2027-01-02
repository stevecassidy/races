"""Content page and post filters."""

import django_filters

from races.apps.cabici.models import ContentPage, Post


class ContentPageFilter(django_filters.FilterSet):
    class Meta:
        model = ContentPage
        fields = {"status": ["exact"]}


class PostFilter(django_filters.FilterSet):
    published_after = django_filters.IsoDateTimeFilter(field_name="published_at", lookup_expr="gte")
    published_before = django_filters.IsoDateTimeFilter(field_name="published_at", lookup_expr="lte")

    class Meta:
        model = Post
        fields = {"status": ["exact"]}
