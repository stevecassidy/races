"""Shared view machinery: the read/write mixin and club scoping base."""

from django.http import Http404
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import serializers, status, viewsets
from rest_framework.permissions import SAFE_METHODS
from rest_framework.response import Response

from races.apps.cabici.api.pagination import StandardResultsSetPagination
from races.apps.cabici.models import Club


class ReadWriteSerializerMixin:
    """Serve reads and writes with separate serializer shapes.

    GETs use ``read_serializer_class``; every write is validated by
    ``write_serializer_class`` and the saved object is re-serialized with the
    read shape, so a create/update response matches what a subsequent GET
    returns.
    """

    read_serializer_class: type[serializers.Serializer]
    write_serializer_class: type[serializers.Serializer]

    def get_serializer_class(self):
        if self.request.method in SAFE_METHODS:
            return self.read_serializer_class
        return self.write_serializer_class

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        read = self.read_serializer_class(serializer.instance, context=self.get_serializer_context())
        headers = self.get_success_headers(read.data)
        return Response(read.data, status=status.HTTP_201_CREATED, headers=headers)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        read = self.read_serializer_class(serializer.instance, context=self.get_serializer_context())
        return Response(read.data)


def read_responses(read_serializer_class):
    """Document create/update responses in the read serializer shape.

    The mixin re-serializes write results with the read serializer, which the
    generator cannot infer from ``get_serializer_class`` alone.
    """

    return extend_schema_view(
        create=extend_schema(responses={201: read_serializer_class}),
        update=extend_schema(responses={200: read_serializer_class}),
        partial_update=extend_schema(responses={200: read_serializer_class}),
    )


class ClubScopedViewSet(ReadWriteSerializerMixin, viewsets.ModelViewSet):
    """A collection nested under a club prefix: ``/clubs/<slug>/<resource>/``.

    The URL club is the tenant boundary: every queryset is scoped to it, so an
    object id belonging to another club resolves to 404 rather than to
    cross-club data, and creates take their owning club from the URL, never
    from the payload.
    """

    club_slug_url_kwarg = "club_slug"
    pagination_class = StandardResultsSetPagination

    def get_club(self) -> Club:
        slug = self.kwargs.get(self.club_slug_url_kwarg)
        club = Club.objects.filter(slug=slug).first()
        if club is None:
            raise Http404(f"Unknown club: {slug}")
        return club

    def get_queryset(self):
        return self.scope_by_club(super().get_queryset(), self.get_club())

    def get_serializer(self, *args, **kwargs):
        """Inject the URL owner into write payloads before validation.

        DRF derives ``UniqueTogetherValidator``s from the model's unique
        constraints (``race``+``rider``, ``user``+``club``+``role``), so the
        owner must be present in the validated data. The URL supplies it;
        ``enforce_url_scope`` still reads the raw payload, so a submitted
        owner that disagrees with the URL remains a 400.
        """

        if kwargs.get("data") is not None:
            data = kwargs["data"].copy()
            self.inject_url_owner(data)
            kwargs["data"] = data
        return super().get_serializer(*args, **kwargs)

    def inject_url_owner(self, data) -> None:
        """Default: no owner to inject; the URL club is applied on save."""

    def scope_by_club(self, queryset, club):
        raise NotImplementedError

    def enforce_url_scope(self, request, field: str, expected_pk) -> None:
        """Reject a write payload that targets an owner outside the URL scope."""

        submitted = request.data.get(field)
        if submitted is not None and str(submitted) != str(expected_pk):
            raise serializers.ValidationError({field: "Must match the collection URL."})
