"""Content page and post serializer pairs (2.5).

``content`` is raw Markdown, returned verbatim; the Astro site renders it.
The owning club comes from the URL (``None`` for global pages) and is passed
to the write serializers as ``context["club"]`` so slug uniqueness can be
checked within the right scope.
"""

from django.utils.text import slugify
from rest_framework import serializers

from races.apps.cabici.models import ContentPage, Post

CONTENT_READ_FIELDS = [
    "id",
    "club_id",
    "slug",
    "title",
    "content",
    "status",
    "published_at",
    "created_at",
    "updated_at",
]
CONTENT_WRITE_FIELDS = ["slug", "title", "content", "status", "published_at"]


class ContentPageSerializer(serializers.ModelSerializer):
    club_id = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = ContentPage
        fields = CONTENT_READ_FIELDS
        read_only_fields = CONTENT_READ_FIELDS


class PostSerializer(serializers.ModelSerializer):
    club_id = serializers.IntegerField(read_only=True)
    author_name = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = [*CONTENT_READ_FIELDS, "excerpt", "featured_image", "author_name"]
        read_only_fields = fields

    def get_author_name(self, obj) -> str | None:
        if obj.author is None:
            return None
        return obj.author.get_full_name() or obj.author.username


class ContentWriteSerializer(serializers.ModelSerializer):
    """Shared write behaviour: optional slug derived from the title, unique per owner."""

    slug = serializers.SlugField(max_length=100, required=False, allow_blank=True)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        slug = attrs.get("slug")
        if not slug and self.instance is None:
            slug = slugify(attrs.get("title", ""))[:100]
            if not slug:
                raise serializers.ValidationError({"slug": "A slug is required when the title has no slug characters."})
        elif not slug:
            # a blank slug on update keeps the existing one
            attrs.pop("slug", None)
            return attrs
        attrs["slug"] = slug

        siblings = self.Meta.model.objects.filter(club=self.context.get("club"), slug=slug)
        if self.instance is not None:
            siblings = siblings.exclude(pk=self.instance.pk)
        if siblings.exists():
            raise serializers.ValidationError({"slug": "This slug is already in use."})
        return attrs


class ContentPageWriteSerializer(ContentWriteSerializer):
    class Meta:
        model = ContentPage
        fields = CONTENT_WRITE_FIELDS


class PostWriteSerializer(ContentWriteSerializer):
    class Meta:
        model = Post
        fields = [*CONTENT_WRITE_FIELDS, "excerpt", "featured_image"]
