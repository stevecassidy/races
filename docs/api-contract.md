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
/api/v1/clubs/{club_slug}/pages/
/api/v1/clubs/{club_slug}/posts/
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
club resolves to 404. The race-day upload/download paths and offline semantics
are specified in [Race-day contract (2.6)](#race-day-contract-26) below.

## Race-day contract (2.6)

Status: designed 2026-12; upload/download implemented (PR 2, checklist 2.6); rider sync feed pending (PR 3).

The race-day app (`apps/raceday`, vendored in 4.7) works offline at the track:
it caches every rider locally, records entries and results on a tablet, and
uploads the whole race when it has a connection. Three endpoints serve it:

```text
GET  /api/v1/clubs/{club_slug}/races/{race_id}/entries/         download
POST /api/v1/clubs/{club_slug}/races/{race_id}/results/upload/  upload
GET  /api/v1/riders/sync/                                       rider cache
```

The club and race come from the URL, as everywhere else: an unknown slug or a
race owned by another club is a 404, and there is no `race` key in any payload.

### Overwrite semantics

**An upload replaces every result for the race.** This is deliberate: officials
save repeatedly during and after a race to be sure the results reach the
server, so a re-upload must always succeed and must leave the race in the
state of the latest payload. There is no version check, `If-Match` or
confirmation flag on the server.

Protection against clobbering results uploaded from another device is a
**client confirmation**: the download and the upload response both carry
`results_count` and `results_uploaded_at`, and the client warns ("this race
already has 42 results, uploaded at 10:14 — overwrite?") before the first
upload from a device whose local copy was not downloaded from, or last
uploaded to, that state. Subsequent saves from the same device do not ask.

Repeat uploads are safe even if a response is lost: new-rider creation is
idempotent (see below), so resending the same temporary rider IDs does not
create duplicate riders.

### Download: `GET .../races/{race_id}/entries/`

Open read, like the results collection. Not paginated — one race's entries are
small and the client needs them in one response to work offline.

```json
{
  "race_id": 3637,
  "results_count": 42,
  "results_uploaded_at": "2026-12-20T10:14:03Z",
  "entries": [
    {
      "rider_id": 1712,
      "rider_name": "Jane Rider",
      "club_slug": "WaratahMastersCC",
      "grade": "B",
      "usual_grade": "C",
      "grade_change": true,
      "number": 14,
      "place": 2,
      "dnf": false
    }
  ]
}
```

- `rider_id` is `Rider.id`, the only rider identifier (fixes D2: entries are
  never keyed by a display string). `rider_name` is display only.
- `grade_change` is derived as `usual_grade != "" and grade != usual_grade`,
  so a download/upload round trip preserves it.
- `number` and `place` are integers or `null` (no bib / not placed).
- `results_uploaded_at` is `null` for a race that has never had an upload.

### Upload: `POST .../races/{race_id}/results/upload/`

Requires a club official of the race's club (or a superuser); others get
401/403. Runs as one transaction holding a row lock on the race, so concurrent
uploads serialise and a rejected upload changes nothing.

```json
{
  "newriders": [
    {
      "temp_id": "ID1",
      "first_name": "Sam",
      "last_name": "Visitor",
      "licenceno": "123456",
      "club_slug": "ADFCycling",
      "gender": "F",
      "year_of_birth": 1980,
      "grade": "C",
      "membership": {"category": "Race", "date": "2027-12-31"}
    }
  ],
  "updatedriders": [
    {
      "id": 1712,
      "licenceno": "654321",
      "membership": {"category": "Club", "date": "2027-06-30", "club_slug": "WaratahMastersCC"}
    }
  ],
  "entries": [
    {"rider": 1712, "grade": "B", "number": 14, "place": 2, "dnf": false, "grade_change": true},
    {"rider": "ID1", "grade": "C", "number": 3, "place": null, "dnf": false, "grade_change": false}
  ]
}
```

**`newriders[]`** — riders first seen at the track (fixes D1: the key is
`newriders`, natively). `temp_id` is any client-generated string; entries refer
to the rider by it. Required: `temp_id`, `first_name`, `last_name`,
`licenceno`, `club_slug`. Optional: `gender` (`M`/`F`), `year_of_birth`,
`grade` (the rider's grade in the race's club), `membership`.

- Creation is idempotent: a rider whose name and licence number match an
  existing rider (the `make_username` key) is reused, not duplicated.
- An unknown `club_slug` records an `unknown_club` error and places the rider
  in the `Unknown` club rather than rejecting the upload.

**`updatedriders[]`** — changes to known riders, by `Rider.id`. Only the
fields present are changed: `first_name`, `last_name`, `licenceno`,
`club_slug`, `gender`, `year_of_birth`, `membership`. An unknown `id` records
an `unknown_rider` error and the record is skipped.

**`membership`** (on either rider list) — a membership verified at the track,
for example by an official checking a licence card or the AusCycling app.

- `category`: `Race`, `Club` or `Ride` (the provider categories, A2); required.
  The client chooses it; the server does not infer it.
- `date`: the date the membership is valid to (ISO `YYYY-MM-DD`); required.
- `club_slug`: the club the membership is held with; defaults to the rider's
  primary club (after any `club_slug` change in the same record).

The server applies the same matching rule as the JustGo import: the rider's
membership with that club expiring in the same year is updated (category,
date), otherwise a new one is created. Either way it is stamped
`last_validated = now`, `validation_error = ""` and `source = "raceday"` —
a race-day check is a real validation, distinguishable from an import by its
source. This replaces the legacy `member_date` / `verifiedMemberDate` keys,
which the server ignored (A8).

**`entries[]`** — the complete result set for the race. Each entry requires
`rider` (a `Rider.id`, or a `temp_id` from `newriders` in the same payload)
and `grade`; optional `number` (integer or `null`), `place` (positive integer
or `null` for unplaced), `dnf` (default `false`), `grade_change` (JSON
boolean, default `false`).

- `usual_grade` is the rider's current grade in the race's club; a rider with
  no grade there is given `grade` as their club grade.
- `grade_change: true` with `grade != usual_grade` updates the rider's club
  grade to `grade` (A9).
- An empty `entries` list is valid and clears the race's results.

After the results are written, the race's pointscores are re-tallied in the
same transaction and `results_uploaded_at` is set.

**Response — `200 OK`:**

```json
{
  "ridermap": {"ID1": 4410},
  "created": 41,
  "deleted": 42,
  "results_count": 41,
  "results_uploaded_at": "2026-12-20T11:02:41Z",
  "errors": [
    {"code": "duplicate_number", "message": "Ignored duplicate result for rider 99 in grade C (number 3)", "ref": "entries[7]"}
  ]
}
```

- `ridermap` maps every `temp_id` to its real `Rider.id`; the client rewrites
  its local entries and cache with it.
- `errors[]` are the per-record problems the upload tolerated; the rest of the
  upload was applied. The client must show them (D4). Codes: `unknown_club`,
  `unknown_rider`, `unknown_temp_id`, `duplicate_rider`, `duplicate_number`.
  `ref` locates the record (`newriders[0]`, `updatedriders[2]`, `entries[7]`).
- A malformed payload (wrong types, missing required fields, an unknown
  membership category) is a `400` with the standard field-error shape, and
  nothing is changed.

### Rider cache: `GET /api/v1/riders/sync/`

The race-day app holds every rider locally so it can find and enter any rider
(visitors included) without a connection. The sync feed serves that cache; it
is separate from the paginated `GET /riders/` list used by the management app.

Requires an authenticated club official: it is a bulk export of every rider
with membership status.

```text
GET /api/v1/riders/sync/                                  full load
GET /api/v1/riders/sync/?updated_after=<iso8601>          delta
```

```json
{
  "server_time": "2026-12-20T09:00:00Z",
  "next": "https://.../api/v1/riders/sync/?cursor=...",
  "results": [
    {
      "id": 1712,
      "first_name": "Jane",
      "last_name": "Rider",
      "club_slug": "WaratahMastersCC",
      "licenceno": "654321",
      "gender": "F",
      "year_of_birth": 1975,
      "grades": {"WaratahMastersCC": "C"},
      "membership": {
        "club_slug": "WaratahMastersCC",
        "category": "Club",
        "date": "2027-06-30",
        "allows_racing": true,
        "source": "raceday",
        "last_validated": "2026-12-20T08:41:10Z"
      },
      "updated": "2026-12-20T08:41:10Z"
    }
  ],
  "deleted": [{"id": 88, "replaced_by": 1712, "deleted_at": "2026-12-19T22:10:00Z"}]
}
```

- **Cursor pagination ordered by `(updated, id)`.** Page-number pagination is
  not safe here: a rider edited mid-sync moves within the ordering and shifts
  later pages, silently skipping a rider. Follow `next` until it is `null`.
- **Watermark:** the client stores the `server_time` of the **first** page of
  a completed sync and sends it as `updated_after` next time. Anything changed
  during the sync is fetched again next time; merging by `id` makes repeats
  harmless.
- `membership` is the rider's current (latest-expiring) membership, or `null`.
- **Deletions:** deleted riders are recorded as tombstones. A delta response
  lists, on its first page, every tombstone newer than `updated_after`; the
  client removes those riders from its cache, and where `replaced_by` is set
  (a merge) repoints any cached entries to the surviving rider. A full load
  has `deleted: []` — the client replaces its cache.
- Tombstones are retained for 400 days. An `updated_after` older than that is
  a `410 Gone`; the client discards its cache and does a full load.
- `updated_after` must be an ISO 8601 timestamp with a timezone; anything else
  is a `400`. This replaces the `?changed=<unix-ts>` filter on `GET /riders/`.

### Model changes this contract requires

- `Race.results_uploaded_at` (nullable datetime).
- `Membership.source`: `import` (JustGo/provider import), `raceday` (verified
  at the track), `manual` (admin or management app). Existing rows: `import`
  where `last_validated` is set, otherwise `manual`.
- `RiderTombstone(rider_id, replaced_by_id, deleted_at)`, written by a
  `post_delete` signal on `Rider`; `mergeriders` records `replaced_by`.

## Content pages and posts (2.5)

Club content follows the club-prefixed rule and is addressed by slug, so the
Astro site can build URLs from content alone:

```text
GET    /api/v1/clubs/{club_slug}/pages/
POST   /api/v1/clubs/{club_slug}/pages/
GET    /api/v1/clubs/{club_slug}/pages/{slug}/
PATCH  /api/v1/clubs/{club_slug}/pages/{slug}/
DELETE /api/v1/clubs/{club_slug}/pages/{slug}/
(same shape for /posts/)
```

Site-wide pages have no owning club (`club_id` is null) and live in a flat
collection:

```text
GET  /api/v1/pages/
GET  /api/v1/pages/{slug}/
POST/PATCH/DELETE (superuser only)
```

- `content` is raw Markdown, returned verbatim; rendering and HTML sanitising
  belong to the presentation layer (Astro, 5.2).
- Visibility: the public sees only `status=published` content whose
  `published_at` is not in the future; drafts and scheduled content are absent
  from lists and 404 on detail. Officials of the URL club (and superusers) see
  everything, and can filter with `?status=draft`. Global-page drafts are
  visible to superusers only.
- `published_at` is set automatically the first time content is saved as
  published, or may be supplied to schedule it.
- Slugs are unique per owner (per club, or among global pages); the same slug
  may exist in several clubs and globally. A slug may be omitted on create and
  is derived from the title.
- Writes: club content is written by officials of the URL club; the owning club
  comes from the URL and a post's `author` is the requesting user — neither is
  accepted from the payload. Responses expose `author_name`, not a user ID.
- `featured_image` is a URL string; media upload is a later concern (4.6).
- Posts are listed newest first; there is no global cross-club post feed in v1.
- Django flatpages have been removed; there is no server-rendered home page.
  `GET /` redirects (302) to `/api/v1/`.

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
- **2.5 implementation (landed 2026-12):** content pages and posts, using the
  same club-prefixed public collection rule plus flat site-wide pages.
- **2.6 implementation:** race-day upload/download contract, rider sync feed
  and offline behaviour (designed above), including race-day membership
  verification.
- **Deferred:** membership as a standalone resource and provider-API-backed
  verification remain deferred pending the AusCycling provider specification.
  Memberships are written today by the JustGo import and by race-day
  verification (2.6). No placeholder endpoint is promised by v1.
- **3.2 implementation:** generated TypeScript client and generated-client
  parity checks.
