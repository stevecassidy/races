# Cabici API v1 — Developer Guide

The v1 API is contract-first: the OpenAPI schema is the executable contract,
and this guide covers the conventions and flows around it.

- **OpenAPI schema:** `/api/v1/schema/` (raw OpenAPI 3.x)
- **Interactive docs:** `/api/v1/docs/` (Swagger UI)
- **Postman collection:** `docs/cabici-api-v1.postman_collection.json`
  (regenerate with `.venv/bin/python bin/generate_api_docs.py`; set the
  `baseUrl` and `accessToken` variables after import)
- **URL decisions and ownership rules:** `docs/api-contract.md`

All v1 endpoints are mounted under `/api/v1/`.

## Conventions

### Pagination

Every list endpoint is paginated with the same envelope (default page size 200,
`?page_size=` up to 1000):

```json
{"count": 1234, "next": "https://...?page=2", "previous": null, "results": []}
```

The **race-day rider sync feed** (`/api/v1/riders/sync/`) is the exception: it
uses cursor pagination ordered by `(updated, id)` — follow `next` until `null`.
Page-number pagination would silently skip a rider edited mid-sync.

### Filtering, search, ordering

- Filters are explicit query parameters per resource (see the schema), e.g.
  `/api/v1/riders/?official=true&gender=F`,
  `/api/v1/clubs/{slug}/races/{id}/results/?dnf=false`.
- `?search=` searches the resource's text fields; `?ordering=` orders by the
  advertised fields (prefix with `-` for descending).

### Errors

Errors use one shape: a JSON object with `detail`, or field-level `400`s as
`{"field": ["message"]}`. Expected client errors are 400/401/403/404/410 —
never a 500. In particular:

- `401` unauthenticated, `403` authenticated but not permitted (writes need a
  club official of the owning club; superusers bypass)
- `404` unknown club slug, or an object id belonging to another club
- `410` on `/api/v1/riders/sync/?updated_after=...` older than tombstone
  retention (400 days) — do a full load instead

### Identifiers and scoping

Club-owned collections are club-prefixed, e.g.
`/api/v1/clubs/{club_slug}/races/`, and the URL club is the tenant boundary:
cross-club ids are 404, and writes take their owner from the URL (a payload
owner that disagrees is a 400). `Rider.id` is the only rider identifier.
Riders are global at `/api/v1/riders/` for cross-club race-day entry.

## Authentication

### 1) Sign in to get tokens

```http
POST /api/v1/auth/token/
Content-Type: application/json

{"username": "your-username", "password": "your-password"}
```

200 returns `{"access": "<jwt-access-token>"}`; the refresh token is an
httpOnly cookie (`api_refresh_token`), not in the body. Bad credentials: 401.

### 2) Call protected endpoints

```http
GET /api/v1/auth/me/
Authorization: Bearer <access-token>
```

Missing/invalid/expired token: 401.

### 3) Refresh

```http
POST /api/v1/auth/token/refresh/
X-CSRFToken: <csrftoken-cookie-value>
```

Reads the refresh cookie, returns a new access token (and rotates the cookie).

### 4) Logout

```http
POST /api/v1/auth/logout/
Authorization: Bearer <access-token>
X-CSRFToken: <csrftoken-cookie-value>
```

Blacklists the refresh token and clears the cookie.

### 5) Auth-related endpoints

Protected: `GET /api/v1/auth/me/`, `GET /api/v1/auth/profile/`,
`PATCH /api/v1/auth/profile/`, `GET /api/v1/me/`, `PATCH /api/v1/me/`,
`GET /api/v1/me/results/`.
Public: `POST /api/v1/auth/register/`, `POST /api/v1/auth/password-reset/`,
`POST /api/v1/auth/password-reset/confirm/`, `POST /api/v1/auth/token/`,
`POST /api/v1/auth/token/refresh/`.

### 6) Password reset

`POST /api/v1/auth/password-reset/` with `{"email": ...}` always returns 200
(generic message). Confirm with
`POST /api/v1/auth/password-reset/confirm/` `{"uid", "token", "new_password"}`;
invalid/expired token: 400.

### 7) Recommended client behavior

- Treat 401 on a protected route as a trigger to refresh once, then retry.
- If refresh fails, clear auth state and re-login.
- Keep the access token in memory only; the refresh token stays in its
  httpOnly cookie.

## Race-day endpoints (2.6)

Full contract: `docs/api-contract.md` § Race-day contract. Summary:

- `GET /api/v1/clubs/{slug}/races/{race_id}/entries/` — download all entries in
  one response (unpaginated), keyed by `rider_id`, with `results_count` and
  `results_uploaded_at`. Public read.
- `POST /api/v1/clubs/{slug}/races/{race_id}/results/upload/` — club official
  only. Body: `newriders[]` (with `temp_id`), `updatedriders[]`, `entries[]`.
  **Every upload replaces the race's results** (repeat saves are expected);
  new riders are idempotent by name + licence. Optional `membership` on a rider
  record records an at-the-track verification (`category` is client-chosen,
  `date` is the expiry) and is stamped `last_validated` + `source: "raceday"`.
  Response: `ridermap`, `errors[]` (coded, with `ref`), `deleted`, `created`,
  `results_count`, `results_uploaded_at`. The client should warn before
  overwriting results it did not produce (using `results_count` /
  `results_uploaded_at`) and must surface `errors[]`.
- `GET /api/v1/riders/sync/?updated_after=<iso8601>` — club officials only.
  Full load replaces the local cache; a delta returns changed riders plus
  `deleted` tombstones (`replaced_by` after a merge) and a `server_time`
  watermark to use as the next `updated_after`.

## Notes

- Bulk export endpoints (member CSV etc.) are **not** part of v1 yet; the
  service layer exists in `races/apps/cabici/services/exports.py`.
- The generated TypeScript client is phase 3.2, built from
  `/api/v1/schema/` once the frontend monorepo exists — not part of this phase.
