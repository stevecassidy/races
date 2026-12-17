# Public API Contract Decisions

Status: 2.2 contract closure, 2026-12-15

This document records the public and member-facing URL decisions for the v1
API. The OpenAPI schema at `/api/v1/schema/` remains the executable contract for
request and response fields.

## Scope model

Club-owned public collections are **club-prefixed** in v1:

```text
/api/v1/clubs/{club_slug}/races/
/api/v1/riders/
/api/v1/clubs/{club_slug}/pointscores/
/api/v1/clubs/{club_slug}/user-roles/
/api/v1/clubs/{club_slug}/pages/          (2.5)
/api/v1/clubs/{club_slug}/posts/          (2.5)
```

The club slug is the explicit tenant boundary. A club-scoped collection must
never return objects owned by another club, even when a caller supplies filters
or an object ID. Public detail and action URLs retain resource IDs where that
is useful, but the server verifies that the object belongs to the club in the
URL. Public reads require no authentication; drafts and private fields are not
returned.

Riders are global because rider identity and details must be available to
any club's race-day entry workflow. The canonical routes are:

```text
GET   /api/v1/riders/
POST  /api/v1/riders/
GET   /api/v1/riders/{rider_id}/
PATCH /api/v1/riders/{rider_id}/
```

The global list includes riders regardless of their primary `Rider.club`, so a
visitor can be found and entered by a second club. Any club official may update
global rider details for race-day licence verification. Club membership status
is not inferred from this rider resource; the Membership/AusCycling workflow
is deferred to its own API.

The v1 contract deliberately does **not** promise global collections such as
`GET /api/v1/races/` or `GET /api/v1/pointscores/`. `GET /api/v1/riders/` is
intentionally global because race-day clients must find visitors as well as
primary club members.
Those routes may be introduced later if a cross-club use case is confirmed;
adding them is backward-compatible with the club-prefixed contract. Until then,
there is no accidental all-club data export and no ambiguity about which club a
presentation-site request addresses. Club scoping is structural: there is no
`?club=` filter to bypass it, writes under a club prefix are bound to the URL
club (an official of another club receives 403, a payload owner that disagrees
with the URL is a 400, and a cross-club object ID is a 404).

Shared catalogues are not club-owned and stay global:

```text
GET /api/v1/racecourses/
GET /api/v1/club-roles/
```

Racecourses are the shared location catalogue; club roles are the shared
role-name catalogue consumed by the club-prefixed `user-roles` collection.

The clubs directory and individual club resource are the exception because
clubs are the tenant directory itself:

```text
GET /api/v1/clubs/
GET /api/v1/clubs/{club_slug}/
```

Race results and race-day operations are nested under the owning race and are
covered by the separate 2.6 contract:

```text
GET /api/v1/clubs/{club_slug}/races/{race_id}/
GET /api/v1/clubs/{club_slug}/races/{race_id}/results/
POST /api/v1/clubs/{club_slug}/races/{race_id}/results/
```

The race in the URL owns the collection: creates take their race from the URL
(a payload that disagrees with the URL is a 400), and a race ID from another
club resolves to 404. The exact upload/download paths and offline semantics
beyond the results collection remain owned by 2.6.

## Member portal

Member resources are user-scoped rather than club-prefixed:

```text
GET   /api/v1/me/
PATCH /api/v1/me/
GET   /api/v1/me/results/
```

These endpoints require JWT authentication. The server derives the user from
the token; a client cannot substitute another user's ID. Results are limited to
the authenticated member and may include the owning club as response context.
The existing `/api/v1/auth/me/` endpoint remains the authentication bootstrap
endpoint during 2.3; it must converge with `/api/v1/me/` before the member portal
is considered complete, rather than creating two divergent profile contracts.

## Resource and identifier rules

- `Rider.id` is the only public rider identifier. Names are display fields, not
  identifiers.
- Club-owned resources expose their owning club and are reachable through a
  club-prefixed collection; the owning relation comes from the URL, never
  from the write payload.
- Riders are global identity/detail resources; `Rider.club` is the primary
  club association, not a visibility boundary.
- Read and write serializers remain separate, with explicit fields: reads use
  the response serializers; writes are validated by the paired write
  serializers and answered in the read shape.
- List responses are paginated (200 default, `?page_size=` selector capped at
  1000, `{count, next, previous, results}` envelope).
- The generated TypeScript client is the sanctioned application client once the
  frontend monorepo exists (3.2).

## Deferred resources and ownership

The domain inventory is complete for planning purposes:

- **2.2 contract:** clubs, racecourses, races, riders, race results,
  pointscores, club roles, user roles, users/auth/sessions, and the public/member
  URL rules above.
- **2.5 implementation:** content pages and posts, using the same club-prefixed
  public collection rule.
- **2.6 implementation:** race-day upload/download contract and offline
  behaviour.
- **Deferred:** memberships and provider-backed verification remain deferred as
  one track pending the AusCycling provider specification. No placeholder
  endpoint is promised by v1.
- **3.2 implementation:** generated TypeScript client and generated-client
  parity checks.
