# Modernization Checklist

The **single task tracker** for the Cabici racing modernization. Section numbers
and phase sequence mirror [MODERNIZATION_PLAN.md](MODERNIZATION_PLAN.md); the
strategy rationale lives there, and the operative frontend architecture in
[REPLANNED_ARCHITECTURE.md](REPLANNED_ARCHITECTURE.md) (React `apps/manage` +
`apps/raceday` same-origin, Astro `apps/web` per-club cross-origin). Per-item
evidence for the model/API findings referenced below lives in
[MODEL_REVIEW.md](MODEL_REVIEW.md).

This file consolidates the former `MODERNIZATION_CHECKLIST_v2.md` (deleted
2026-12-15); items completed under earlier revisions of the plan remain marked.

**Development Approach:** Work happens on short-lived branches cut from
`modernization`, each landing as a reviewed pull request. `modernization` is the
integration branch and is never committed to directly. Production remains stable
on `master` until the single cutover. See
[MODERNIZATION_PLAN.md](MODERNIZATION_PLAN.md) → Branch Strategy.

**Status refreshed 2026-12-30:** Phase 3 (frontend monorepo + app scaffolds,
devcontainer removed, schema enum names made deterministic via
`ENUM_NAME_OVERRIDES`) landed on `modernization`; Phase 4 started with 4.7 —
the raceday app was vendored by source copy (see 4.7; its test/lint migration
is pending). Phase 1 and 2.0–2.1 complete; 2.2–2.4 partially landed;
Phases 5–7 not started.

---

## ✅ Phase 1: Foundation — COMPLETE

Summary of what landed (weeks 1–4):

- Django 4.2 → 5.2, Python 3.14, all versions pinned in
  `requirements/{base,dev,production}.txt`
- Black (line-length 120) / ruff / mypy (shallow) / pre-commit / CI in place;
  both lint tools exclude `races/apps/cabici/migrations/`
- Obsolete frontend packages removed (`django-bootstrap-form`,
  `django-pagination`, webtest, pinax analytics); allauth / DRF / gunicorn /
  whitenoise updated
- 49 tests passing at exit, coverage 44% (CI floor 42%)

### Phase 1 Exit Notes (2026-10-11)

Verified on a throwaway virtualenv built from `requirements/dev.txt`:

```bash
ruff check .                 # clean
black --check .              # clean
python bin/develop.py check  # no issues
python bin/develop.py makemigrations --check --dry-run   # no changes
mypy races                   # no issues (68 files at the time)
python bin/runtests.py       # 49 tests, OK, 1 skipped
coverage report              # 44% (CI floor 42%)
```

What the pass actually uncovered and fixed (the branch did **not** boot on a
clean install before it):

1. `bootstrapform` was still in `INSTALLED_APPS` after the package was dropped →
   `ModuleNotFoundError` for CI, Docker and any new developer.
2. `debug_toolbar` was wired into the shared base settings but only installed in
   `dev.txt` → same failure for production settings.
3. `0001_initial` still imported `geoposition.fields` (submodule removed) → any
   `migrate` on a clean install crashed.
4. The vendored `GeopositionField` lost its descriptor, so in-memory instances
   held strings while reloaded ones held `Geoposition` (failing test).
5. `SECRET_KEY` was a committed literal; it now comes from the environment and
   production refuses to start without it.
6. CI only ran on `master`, so the modernization branch was untested.
7. The Docker image installed the dev toolchain and had no PostgreSQL driver.

Known gaps carried into Phase 2, and where they ended up:

- Coverage 44% vs the >80% target → tracked in 2.8 (`fail_under` ratchet).
- `forms.py` imported by nothing → still outstanding (port or delete with the
  template cleanup, 6.4).
- `feeds.py` unrouted and unre-routable as-is (A3) → resolved by deletion in a
  later pass.
- `usermodel.save_rider()` dead Strava callback → deleted in 2.0.
- Lint debt quarantined by `per-file-ignores` in `pyproject.toml` for
  `races/ingest/*` and `races/apps/cabici/tests/*`; the ingest quarantine died
  with 2.0, the tests one clears as those modules are rewritten (2.8).
- `TIME_ZONE = 'Europe/Helsinki'` in base settings for a NSW racing app —
  **still unresolved**, needs an owner decision (changing it shifts displayed
  times).

**Phase 2 planning outcome (2026-10-11):** a full review of the model and API
layers found nine live model defects (A1–A9), four client/contract defects
(D1–D4), nine integrity gaps (B1–B9) and twelve structural issues (C1–C12), and
concluded the API should be rebuilt rather than adapted; the race-day upload
gets its own section (2.6) for its offline contract, not for any external
client — the deployed client is served by `master` until the single cutover.
See [MODEL_REVIEW.md](MODEL_REVIEW.md).

---

## ⏳ Phase 2: Backend API Rebuild — IN PROGRESS

Goals:

1. Complete the API for **all** domain resources
2. Add content management endpoints for the Astro presentation site
3. Support both same-origin (management apps) and cross-origin (Astro) auth
4. Retire `api.py` once the new API covers its surface

Each numbered section is its own branch and PR (e.g.
`feature/phase2.4-write-permissions`); split further when a section is too
large to review in one sitting.

### 2.0 Retirement Pass — ✅ COMPLETE

Landed in two commits: `c6e89b0` on `modernization`, then the remainder on
`chore/phase2.0-finish-retirement`. **3,463 Python lines removed** (3,037 + 426),
11 dependencies, 7 VCR cassettes, 7 model fields.

- [x] Delete `races/ingest/` + commands `ingest`, `csvingest`, `harvestclubs`,
      `loadusers`, `wmccimport` (out-of-date pipelines)
- [x] Delete the withdrawn AusCycling polling: `auscycling.py`,
      `validate_memberships.py`, `Club.validate_membership()`, the 3 `Club`
      credential fields and 2 `Membership` validation fields (closes C9)
- [x] Delete `Race.load_excel_results()` + its 4 tests (closes A5/A6)
- [x] Delete the dead import/parse paths in `usermodel.py` — `save_rider()`,
      `parse_img_members()` + `IMG_MAP`,
      `RiderManager.update_from_tidyhq_spreadsheet()` and `find_user()`,
      `RaceResult.pointscores()` (closes A4)
- [x] Delete dead schema: `RacePrototype`, `Club.icalurl`, `Club.icalpatterns`
      (closes C4); orphaned `Club.ingest_race_list()` and
      `RaceCourseManager.find_location()`; collapsed the now-empty
      `ClubManager`/`RaceCourseManager`
- [x] Delete the three unreachable export views in `views.py`
- [x] Delete dead tests: `testingest.py`, `imgsampledict.py`, 7 VCR cassettes
      (closes A7)
- [x] Final dependency set: `icalendar`, `ngram`, `beautifulsoup4`/`bs4`,
      `requests`, `vcrpy`, `pytz`, `python-dateutil`, `pyexcel`, `pyexcel-xls`,
      `openpyxl`, `django-cors-headers` all out
- [x] **Keep, move to `services/`** (real domain rules): pointscore
      score/tally/recalculate, `tally_pointscores`, `fix_small_races`
      (`services/pointscore.py`); official allocation, promotion and performance
      reports, `classification` (`services/officials.py`)

> **Process correction.** The first version of this section claimed every
> dropped dependency was "verified used only by code deleted in this pass".
> That was false for `ngram` (still imported by the *kept* `find_location()`)
> and `bs4` (the `usermodel.py` deletions had been silently reverted by a stray
> `git checkout -- .`). Both surfaced as CI failures hidden locally by lingering
> `.venv` packages. The dead code is now genuinely gone and verification is by
> **pristine-environment install**, not grep reasoning: 38-package dev venv →
> 45 tests OK; 18-package prod venv → `check` clean. Lesson recorded: never mark
> a checklist item `[x]` before its commit exists.

### 2.1 Model Hardening — ✅ COMPLETE (pre-deploy constraint check outstanding)

Merged as PR #33 (completing C8/C11/A3); earlier slices landed as
`fix/phase2.1-pointscore-config`, `fix/phase2.1-membership-categories`,
`fix/phase2.1-grade-change`, `refactor/phase2.1-merge-models` and the three C2
service slices.

- [x] A1: `PointScore.score()` reads its own `points` / `smallpoints` /
      `smallthreshold` / `participation` fields; defaults reproduce legacy
      output exactly (`test_score_uses_configured_scale` /
      `test_default_scale_matches_legacy_values`)
- [x] A1b: deleted the decorative `PointScore.method` field — migration `0018`
- [ ] **Residual hardcode from A1:** the tiny-field rule (`numberriders < 6`,
      winner gets 3) is now the documented constants `TINY_RACE_FIELD` /
      `TINY_RACE_POINTS` but has **no** `PointScore` field — decide before a
      second club onboards
- [x] A2: membership categories are the AusCycling set — `Ride`, `Club`, `Race`,
      with `Club`/`Race` entitling the holder to race. Re-mapped stored data in
      migration `0019` (`race`→`Race` 6,076 rows; `ride`+`non-riding`→`Ride`
      116+96), verified forward and reverse against a copy of the dev database.
      `Membership.allows_racing` + `RACING_CATEGORIES` replace single-literal
      filters
- [x] **A9 — the one live production bug:** `grade_change == "y"` vs the boolean
      both clients send → in-race grade changes never applied. `_truthy()`
      accepts the JSON boolean (and legacy `"y"`); the serializer exposes
      `grade_change` as `grade != usual_grade`
- [x] A3: `Race`/`Rider.get_absolute_url()` point at the v1 API routes
      (`race-detail`, `rider-detail`), not retired template names (PR #33)
- [x] Unique constraints: `Club.slug`, `ClubRole.name`,
      `Membership(rider, club, category, date)`, `ClubGrade(rider, club)`,
      `UserRole(user, club, role)`, `PointscoreTally(pointscore, rider)`;
      `ClubGrade.save()` override replaced by `cabici_clubgrade_uniq`;
      conditional bib uniqueness (`cabici_raceresult_bib_uniq`,
      `number IS NOT NULL`); indexes on `Race(date, status)` and
      `PointscoreTally(pointscore, -points)` — migrations
      `0020_integrity_constraints`, `0021_membership_club_required`
- [ ] **Before deploy:** run `python manage.py checkconstraints` against a
      production copy (read-only; non-zero exit if any) and resolve the reported
      duplicates — `--fix` handles the unambiguous Membership/UserRole/ClubRole
      cases, the rest need a human decision. Development fixtures verified clean
- [x] C1: `usermodel.py` merged into `models.py` and deleted; the six
      function-level circular imports are gone. No migration required
- [x] C2: domain operations extracted into `services/` — `results.py`
      (race-day upload owns transaction + race row lock, typed `ResultUpload`,
      400 not 500), `pointscore.py`, `officials.py`, `exports.py` (data-only row
      builders). **C2 is complete**
- [x] **C3:** one `user_is_club_official(user, club=None)` rule for every write
      (official of the owning club, or superuser; no-Rider denied not 500); v1
      writes use `ClubOfficialPermission` — global/unowned resources (Club,
      RaceCourse, ClubRole) allow any club official; create/update payloads are
      bound to their club per-view (PR #32)
- [x] **C5/C6:** `Race.grading` is a JSON list in the serializer; `place` uses
      NULL as the only unplaced value (upload maps client `0` to NULL); the
      `dob` sentinel is gone with the field (data minimisation, PRs #29/#30);
      `Rider.commissaire` keeps free text with an empty-string default
- [x] **C8:** explicit `Rider.updated` delta tracking — Membership/ClubGrade
      signals touch the timestamp (`signals.py`), and the v1 API exposes
      `updated` on riders plus a `?changed=<unix-ts>` filter for delta sync
      (PR #33)
- [x] **C11/C12:** N+1 elimination — officials/grade/tabulate prefetch-friendly,
      and `recalculate`/`tally_race` batch their per-result lookups (field
      sizes, promotion windows, tallies) into a handful of queries with a
      query-count regression test; `Club.statistics()` returns counts only
      (PR #33)
- [ ] **Membership — partly DEFERRED (owner decision, 2026-10-21; revised
      2026-12), pending the AusCycling provider spec.** **A8** (race-day
      verification on upload) moved to 2.6. Still deferred: membership as a
      resource, `Rider.current_membership` (**C10**), and the verification
      semantics. Settled and staying: the `Ride`/`Club`/`Race` categories (A2).
      When the spec lands: capture the provider category set, define the
      `MembershipSource` seam, and never put a provider client secret in a
      model field again (C9)

### 2.2 API Contract & OpenAPI Design

- [x] Enumerate all resources and record ownership/disposition in
  [`docs/api-contract.md`](docs/api-contract.md): clubs, racecourses, races,
  riders, memberships, club roles, user roles, club grades, race staff, race
  results, pointscores, pointscore tallies, users/auth/sessions, and content
  pages/posts. Membership/provider verification remains deferred as one track;
  pages/posts are owned by 2.5.
- [x] Design race-day upload/download contract (see 2.6) —
  [`docs/api-contract.md` § Race-day contract](docs/api-contract.md#race-day-contract-26)
- [x] Design public read endpoints in [`docs/api-contract.md`](docs/api-contract.md):
  club-owned collections use `/clubs/<slug>/...` in v1; the global `/races/`
  collection is deliberately deferred, not promised. Clubs remain available
  through `GET /clubs/` and `GET /clubs/<slug>/`.
- [x] Design member portal endpoints (auth required) in
  [`docs/api-contract.md`](docs/api-contract.md): `GET/PATCH /me/` and
  `GET /me/results/`, converging with the existing `/auth/me/` bootstrap.
- [x] Implement the member portal endpoints: `GET/PATCH /api/v1/me/` (shares
  `profile_payload` with `/auth/me/` and `/auth/profile/`, so the profile
  contracts cannot drift) and `GET /api/v1/me/results/` (paginated, scoped to
  the authenticated member's Rider, empty list for a user without one)
- [x] One consistent public identifier per concept (`Rider.id` everywhere),
  recorded in the contract decisions
- [x] Explicit read/write serializer shapes for all resources currently exposed
  in v1; no `fields='__all__'` in the new contract serializers
- [x] `django-filter` FilterSets for the initial v1 contract: `?status=`,
  `?date_after=`, `?search=`, `?ordering=` (the `?club=` filter is superseded
  by the club-prefixed routes in 2.4 — club is the URL, not a filter) and the
  associated list filters are implemented for the v1 resources shipped in
  `races/apps/cabici/api/`
- [x] Domain operations as explicit actions in the initial v1 contract:
  - `POST /api/v1/pointscores/{id}/recalculate/`
  - the action pattern is in place for later bulk/allocation endpoints
- [x] **OpenAPI schema is live for the v1 contract** — served under
  `/api/v1/schema/` and `/api/v1/docs/`
- [ ] Generate TypeScript client into `frontend/packages/api-client` (3.2)
- [x] Initial contract test coverage is in place for the v1 schema and
  endpoints/actions, including racecourses, race results and user roles
  (`races/apps/cabici/tests/test_api_contract.py`); full generated-client parity
  remains a frontend monorepo follow-up
- [x] Contract decisions are recorded in
  [`docs/api-contract.md`](docs/api-contract.md); implementation of the
  club-prefixed collections, pagination and serializer split remains 2.4

### 2.3 Authentication & Authorization

- [x] Install `djangorestframework-simplejwt`; access + refresh endpoints
  (`/api/v1/auth/token/`, `/api/v1/auth/token/refresh/`) and initial
  authenticated profile endpoint (`/api/v1/auth/me/`)
- [x] Register / password reset (request + confirm) / profile endpoints
  (`/api/v1/auth/register/`, `/api/v1/auth/password-reset/`,
  `/api/v1/auth/password-reset/confirm/`, `/api/v1/auth/profile/`)
- [x] Logout + refresh hardening
  (`/api/v1/auth/logout/` blacklists refresh tokens and refresh rotation is
  enabled)
- [ ] Local-account rollout only; social/OAuth auth is deferred. Session auth
  stays for `/admin/`
- [x] **CORS deleted for same-origin rollout** (no `django-cors-headers`/`CORS_*`
  settings)
- [x] **Management apps (same-origin):** access token in memory; refresh token
  in `httpOnly` `SameSite=Strict` cookie; CSRF protection on
  cookie-authenticated refresh/logout writes
- [ ] **Astro site (cross-origin):** public endpoints need no auth; member
  endpoints use JWT `Authorization: Bearer <access>`; refresh flow via Astro API
  routes (Astro sets the `httpOnly` refresh cookie)
- [x] Permission classes applied uniformly: reads open for public resources (or
  authenticated for member resources); writes require an official of the owning
  club (`ClubOfficialPermission`), global/unowned resources allow any club
  official (PR #32)
- [ ] Fix carried-over defects:
  - [x] Password reset no longer 500s on a known email, and unknown emails get
    a uniform neutral 200 — not 401, which would let an attacker probe which
    addresses have accounts (owner review decision on PR #48, superseding the
    earlier 401 note). The reset email links into the SPA
    (`SpaPasswordResetForm`; the stock form's template reversed the unrouted
    `password_reset_confirm` view)
  - User without a Rider must not 500 on `user.rider.club` (partially done:
    `/api/v1/auth/me/` now returns nullable rider fields instead of 500)
- [x] allauth links resolve into `apps/manage` SPA routes (password reset, email
  confirmation) — `ACCOUNT_ADAPTER = races.apps.cabici.adapters.AccountAdapter`
  plus `FRONTEND_BASE_URL` / `FRONTEND_*_PATH` settings

### 2.4 Core CRUD Implementation

Target code structure (landed 2026-12: `api/{views,serializers,filters,urls,permissions,pagination}.py`
is split into per-resource packages):

```
races/apps/cabici/
  models.py
  services/
    __init__.py
    results.py, pointscore.py, officials.py, exports.py
  api/
    __init__.py
    urls.py              # explicit route map = the contract
    pagination.py
    permissions.py
    filters/             # per-resource modules, re-exported from __init__
    serializers/         # one module per resource, read/write split
    views/               # per-resource modules + base.py/root.py/auth.py
```

- [x] ViewSets for the core resources under `/api/v1/` via an explicit URL map
  in `api/urls.py`. DRF's `DefaultRouter` was considered and deliberately not
  used (2026-12): it cannot express the club-prefixed nesting
  (`clubs/{slug}/races/{race_pk}/results/`) without a third-party nested
  router, and the hand-written map reads line-for-line against
  `docs/api-contract.md`.
- [x] Explicit serializer fields on the shipped resources (`api/serializers/`,
  one module per resource, no `__all__` on the serializer classes), with the
  read/write shape split shipped (2026-12): reads use the response
  serializers, writes are validated by the paired `*WriteSerializer` classes,
  and create/update responses are re-serialized into the read shape
- [x] `select_related` / `prefetch_related` on every queryset
- [x] Schema annotations (`drf-spectacular`) on the shipped viewsets/actions
- [x] Club scoping via club-prefixed v1 routes (2026-12).
  `/api/v1/clubs/{club_slug}/` owns the club collections:
  `races`, `pointscores`, `user-roles`, and race results nested at
  `clubs/{slug}/races/{race_pk}/results/`. Unknown club slugs and cross-club
  object IDs are 404s; writes take their club/race from the URL (a payload
  owner that disagrees is a 400). `riders` is intentionally global at
  `/api/v1/riders/`: race-day clients must find visitors as well as primary
  club members, and any club official may update global rider details.
  Membership status and AusCycling verification remain deferred. `clubs`,
  `racecourses` and `club-roles` remain global catalogues (see
  `docs/api-contract.md`).
- [x] Pagination on every list endpoint (200 default, 1000 max,
  `?page_size=` selector, `{count, next, previous, results}` envelope) via
  `api/pagination.py`, lifted from the legacy `StandardResultsSetPagination`
- [x] `transaction.atomic()` around every multi-row write: pointscore
  `recalculate` is wrapped; registration is already atomic; v1 has no other
  multi-row writes yet
- [x] **Write permissions:** every shipped ViewSet uses `ClubOfficialPermission`;
  writes require an official of the owning club, while global/unowned resources
  allow any club official (PR #32)

### 2.5 Content Management API (New)

- [x] `ContentPage` model (2026-12):
  - `club` (FK, nullable for global pages)
  - `slug`, `title`, `content` (Markdown)
  - `status` (`draft` / `published`)
  - `created_at`, `updated_at`, `published_at` (auto-set on first publish;
    a future value schedules the content)
  - slug unique per club, and among global pages (conditional unique
    constraints, since `unique_together` does not constrain NULL clubs)
- [x] `Post` model: same fields (club required) plus `excerpt`,
  `featured_image` (URL string; uploads deferred to 4.6), `author` (FK to
  User, set from the request)
- [x] Endpoints, club-prefixed per [`docs/api-contract.md`](docs/api-contract.md):
  - `GET/POST /api/v1/clubs/<club>/pages/`, `GET/PATCH/DELETE .../pages/<slug>/`
  - `GET/POST /api/v1/clubs/<club>/posts/`, `GET/PATCH/DELETE .../posts/<slug>/`
    (paginated, newest first)
  - `GET /api/v1/pages/`, `GET /api/v1/pages/<slug>/` — site-wide pages;
    writes superuser only
  - Public reads see published content only; officials of the URL club (and
    superusers) also see drafts/scheduled content; writes club officials only
- [x] Admin registration for pages and posts
- [x] Django flatpages removed (2026-12): the only remaining flatpage was the
  old home page, so nothing was ported. The app, middleware, `HomePage` view
  and templates are gone, migration `0026` drops the flatpage tables, and `/`
  now redirects (302) to the browsable v1 API root
- [ ] Management app gets a Markdown editor for pages/posts (4.6)
- [ ] Astro renders Markdown (server-side or at build time, 5.2) — and
  sanitises the rendered HTML

### 2.6 Race-Day Contract Implementation

No legacy shape to preserve — the whole stack (new API + rebuilt apps) cuts
over together; the deployed client keeps being served by `master` until then.

- [x] Contract designed (PR 1, 2026-12):
  [`docs/api-contract.md` § Race-day contract](docs/api-contract.md#race-day-contract-26).
  Owner decisions: club-prefixed paths; uploads always overwrite (repeat saves)
  with a client-side confirmation; membership verification in the upload with a
  client-chosen category, stamping `last_validated` and `source`; tombstones
  for deleted riders
- [x] Model changes (migration `0027`, PR 2): `Race.results_uploaded_at`,
  `Membership.source` (`import`/`raceday`/`manual`, backfilled from
  `last_validated`), `RiderTombstone` + `post_delete` signal; `mergeriders`
  records `replaced_by`; JustGo import sets `source = import`
- [x] Upload endpoint (PR 2, `test_api_raceday.py`):
  `POST /api/v1/clubs/<slug>/races/<id>/results/upload/`
  - Atomic, row-locked, club official of the race's club (URL club)
  - Typed serializer: `newriders[]` (`temp_id`, idempotent by name+licence),
    `updatedriders[]`, `entries[]`; malformed payload is a 400, nothing changed
  - Membership verification: update/create by (club, expiry year), set
    `last_validated`, `source = raceday`
  - Sets `results_uploaded_at`; re-tallies pointscores in the transaction
  - Re-upload keeps the stored `usual_grade`, so a download/upload round trip
    preserves `grade_change`
  - Returns `ridermap`, coded `errors[]` with `ref`, `deleted`, `created`,
    `results_count`, `results_uploaded_at`
  - Legacy `/api/raceresults/` adapts through `services.results.legacy_payload`
    until 2.8
- [x] Download endpoint (PR 2): `GET /api/v1/clubs/<slug>/races/<id>/entries/`
  - Unpaginated; entries keyed by `rider_id`; `grade_change` derived
  - `results_count` / `results_uploaded_at` for the client overwrite warning
- [x] Rider sync feed (PR 3, `test_api_raceday.py`):
  `GET /api/v1/riders/sync/?updated_after=<iso8601>`
  - Club officials only (`AnyClubOfficialPermission`); cursor pagination on
    `(updated, id)` with `next` links; `server_time` watermark; full race-day
    rider shape (names, club slug, licenceno, grades, current membership)
  - Tombstones (with `replaced_by` after a merge) on the first page of a delta;
    pruned past 400-day retention; `410` for an older watermark, `400` for a
    malformed/naive `updated_after` or cursor
  - `?changed=` removed from `GET /riders/` (legacy `/api/riders/?changed=`
    stays until 2.8)
- [ ] Legacy `api.py` + DRF token auth deleted on this branch once the new API
  covers the surface (2.8); production keeps the `master` copy until cutover
- [ ] Client-side fixes on vendoring (4.7): **D1** (`newriders` vs `riders`),
  **D2** (`riderid` vs display string), **D4** (surface `errors[]`), with
  regression tests through the real HTTP boundary

### 2.7 API Documentation

- [x] `drf-spectacular` generating OpenAPI 3.x — schema serves with 0 errors at
  `/api/v1/schema/`, every operation annotated (PR: phase2.7)
- [x] Interactive docs at `/api/v1/docs/` (Swagger UI), schema at
  `/api/v1/schema/` — kept under the versioned prefix deliberately; the
  unversioned `/api/docs/` alias is a Phase 6 cutover nicety, not promised
- [x] Postman collection generated from the schema:
  `docs/cabici-api-v1.postman_collection.json` via
  `bin/generate_api_docs.py` (35 path groups, 80 requests)
- [x] Usage guide: `docs/api-developer-guide.md` covers auth flow, pagination /
  filtering / ordering / error conventions, scoping rules, and the race-day
  upload/download/sync endpoints; notes that bulk exports are not in v1 yet
  and the generated TS client is phase 3.2
- [x] API root advertises `rider_sync`; schema test covers the 2.6 paths

### 2.8 Test Suite Rebuild & Retirement of `legacy_api.py`

- [x] Per-resource endpoint tests (CRUD, filters, pagination, permissions,
  errors): `test_api_contract.py`, `test_api_scoping.py`, `test_api_permissions.py`,
  `test_api_raceday.py`
- [x] Service-layer tests (upload, bulk create, allocation, recalculation):
  `testservices.py`, `testpointscore.py`, `testofficials.py`, `testexports.py`
  (in place from 2.1, upload suite ported to the typed payload in 2.6)
- [x] Content API tests (public read, official write, drafts hidden):
  `test_api_content.py` (2.5)
- [x] Auth tests (login, refresh, logout, failure paths): `test_api_auth.py` (2.3)
- [x] Coverage: measured 86% total, `api/` + `services/` 89–100%;
  `fail_under` raised 42 → 80 in `pyproject.toml` (CI gate)
- [x] **Deleted `legacy_api.py` + its URL pairs** (`urls.py` is now just the
  root redirect), `rest_framework.authtoken` + `TokenAuthentication`, and the
  `SAVE_RESULT_UPLOADS` debug dump (base + production settings).
  `testapi.py` deleted with it; model `get_absolute_url`s repointed at the
  `v1:` routes and `testmodels.py` updated. Legacy `racestaff` flat routes
  retired — allocation stays in `services/officials.py` + admin until a v1
  collection is needed
- [ ] Contract test: generated TS types match served schema — **moved to 3.2**
  (the client does not exist yet; same correction as 2.7)

---

## Phase 3: Frontend Monorepo Setup — done 2026-12-30

### 3.1 Workspace & Tooling

- [x] Root `package.json` with pnpm workspaces (`frontend/apps/*`,
  `frontend/packages/*`); Node 24 pinned (`frontend/.nvmrc` + `packageManager:
  pnpm@12.16.1`)
- [x] Shared TypeScript, ESLint, Prettier configs at `frontend/` level
  (`tsconfig.base.json`, `eslint.config.js`, `.prettierrc`)
- [x] Frontend CI workflow (`.github/workflows/frontend-ci.yml`: `pnpm install
  --frozen-lockfile`, `lint`, `format:check`, `tsc`, `vitest run`, `build`);
  path filters so Python CI skips on `frontend/**` changes (`paths-ignore` in
  `ci.yml`) and vice versa (`paths` in `frontend-ci.yml`)
- [x] `.devcontainer`/`dot.devcontainer` removed (2026-12-30) — not used in
  practice; Node 24 pinned via `frontend/.nvmrc` + `packageManager` instead

### 3.2 Package: `api-client`

- [x] Package scaffolded at `frontend/packages/api-client` with a `generate`
  script (`bin/develop.py spectacular --urlconf races.apps.cabici.api.urls`
  → `openapi-typescript`) — 2026-12-30; the generated `src/api.gen.ts` is
  committed since 4.7 (first consumer: `apps/raceday`), exposed via
  `src/index.ts` (`paths` / `operations` / `components` types)
- [x] Schema enum naming made deterministic — `ENUM_NAME_OVERRIDES` in
  `SPECTACULAR_SETTINGS` names the colliding choice sets (`RaceStatusEnum`,
  `ContentStatusEnum`, `RaceCategoryEnum`, `MembershipCategoryEnum`); `generate`
  now runs with 0 warnings/errors — 2026-12-30
- [x] Versioned alongside the API — CI job `api-client-sync` in `ci.yml`
  regenerates the client and fails on any diff of `api.gen.ts` (4.7)
- [x] Typed runtime client — `src/client.ts` exports `createApiClient =
  createClient<paths>` (openapi-fetch 0.17): `client.GET(path, {params})` is
  fully typed from the path literal, so callers never annotate responses by
  hand (4.7)
- [ ] Consumed by all three apps — `apps/raceday` done in 4.7; `apps/manage`
  and `apps/web` follow in Phases 4/5

### 3.3 Package: `ui` (deferred)

- [ ] Create when a second consumer needs shared components (still deferred
  2026-12-30)
- [ ] MUI theme + common components (buttons, forms, tables, layouts)

### 3.4 App Scaffolds

- [x] `frontend/apps/manage/` — Vite + React 18 + TS + MUI + Vitest scaffold
  (minimal page, builds/tests green) — 2026-12-30
- [x] `frontend/apps/web/` — Astro + React islands + TS scaffold (minimal page)
  — 2026-12-30
- [x] `frontend/apps/raceday/` — Phase 3 placeholder scaffold (same stack) —
  2026-12-30; the production app is vendored over it in 4.7

---

## Phase 4: Management Frontend (React) — 4.7 raceday vendored and migrated to the v1 API

**Stack:** React 18 + Vite + TypeScript + MUI + TanStack Query + React Hook Form
+ React Router 6 + Vitest. Matches the race-day app so `packages/ui` and
`packages/api-client` are used identically by both.

### 4.1 `apps/manage` — Setup & Auth

- [ ] Configure API client with same-origin auth (memory access + cookie
  refresh)
- [ ] Login / logout / register forms
- [ ] Password reset flow (links into SPA routes)
- [ ] Protected routes
- [ ] User profile page
- [ ] Main layout (nav, footer, responsive)

### 4.2 Club Management

- [ ] Club list & detail views
- [ ] Club dashboard
- [ ] Club member management
- [ ] Club statistics

### 4.3 Race Management

- [ ] Race list with filters (date, club, status)
- [ ] Race detail view
- [ ] Race creation / edit forms
- [ ] Bulk race creation
- [ ] Race officials management
- [ ] Race status management

### 4.4 Rider Management

- [ ] Rider list with search
- [ ] Rider detail / profile
- [ ] Rider creation / editing
- [ ] Rider grade management
- [ ] Rider autocomplete (for race-day prep)

### 4.5 Results & Pointscores

- [ ] Result display
- [ ] Pointscore list & detail
- [ ] Pointscore audit view
- [ ] Pointscore recalculate action
- [ ] Export functionality (CSV)

### 4.6 Content Editor (New)

- [ ] List pages/posts
- [ ] Create/edit page form (Markdown editor)
- [ ] Draft / publish workflow
- [ ] Preview rendered Markdown

### 4.7 `apps/raceday` — Vendor & Integrate

- [x] Sources copied into `frontend/apps/raceday` — 2026-12-30. **DECISION:
  plain source copy, not `git subtree add`** (decided 2026-12-30): upstream
  `stevecassidy/cabici-raceday-react` (private; local clone used) remains the
  production deployment and future changes are re-synced by re-copying; the
  D1/D2 provenance evidence lives in MODEL_REVIEW.md, so in-repo blame history
  is not required. Copied from upstream `main` @ `7fb7ab9`; Phase 3 placeholder
  removed. `package.json` adapted for the workspace (`@cabici/raceday`, dropped
  its own `packageManager`/`engines.pnpm` — root `packageManager` + `.nvmrc`
  govern, `test` = `vitest run` so CI doesn't enter watch mode, `typecheck`
  added); `PROJECT_CONTEXT.md`, `LICENSE`, `examples/` carried over. Vendored
  code is excluded from the shared gates for now: `apps/raceday/**` in the root
  ESLint/Prettier ignores, `frontend` in ruff/black excludes and the
  pre-commit python hooks.
- [x] **KNOWN ISSUE resolved:** 12 tests failed in
  `src/__tests__/results-page.test.tsx` and `results-upload.integration.test.tsx`,
  and `tsc` reported 11 `toBeInTheDocument` errors in the same two files.
  Aligned `apps/raceday` onto the workspace Vitest 3.2.7 + jest-dom versions,
  registered jest-dom in `vitest.config.ts`, and fixed test types. All 35
  vendored tests pass in the workspace.
- [x] Migrate vendored code onto the shared ESLint 9 / Prettier configs
  (removed the `apps/raceday/**` ignores and `.eslintrc.cjs`)
- [x] Integrate `packages/api-client` (replace hand-written types/axios calls)
  — 4.7: the generated `paths`/`components` types are the only wire shapes;
  `utils/api.ts` is a same-origin **openapi-fetch** transport (axios removed):
  `createApiClient<paths>` calls are typed by path literal, `unwrap()` narrows
  the `{data, error}` union into `ApiError`, `getAllPages()`/`parseNextPage()`
  follow paginated `next` links through the runtime path cast, and client
  middleware does Bearer-in-memory + httpOnly refresh cookie + CSRF header on
  writes + 401 → refresh → retry; Vite proxies `/api` in dev so the cookie
  flow is same-origin there too
- [x] Migrated off `AUTH_HEADER_PREFIX = 'Token'` + `localStorage` token
  storage (2.3): login via `POST /api/v1/auth/token/`, session bootstrap from
  the refresh cookie, `POST /api/v1/auth/logout/` on logout
- [x] Fix **D1**: uploads send `newriders[]`/`updatedriders[]` natively, entries
  reference new riders by `temp_id`
- [x] Fix **D2**: downloads map entries by `rider_id`, never a display string
- [x] Fix **D4**: server `errors[]` surface in `EntryContext.uploadErrors` and
  in the sidebar/results UI
- [x] Subpath mounting: `/raceday/` (vite `base`, router `basename`, PWA scope)
- [x] Regression tests through the real HTTP boundary:
  `src/__tests__/http-boundary.test.ts` runs the real axios transport against
  a real local HTTP server and asserts the D1/D2/D4 wire rules
- [x] Offline contract preserved: full load + `localStorage` cache + delta
  merge via `/api/v1/riders/sync/` (`updated_after` watermark, cursor pages,
  tombstones dropped, 410 → full reload). Known edge: a merged rider's
  `replaced_by` is not yet used to remap local entries (surfaced via upload
  `errors[]` / next download)
- [x] Carry over `PROJECT_CONTEXT.md` from the app repo (the app's design
  record) — landed with the vendoring commit

### 4.8 Testing & Quality

- [ ] Component tests (Vitest + React Testing Library)
- [ ] Integration tests for key user flows
- [ ] Accessibility audit (WCAG 2.1 AA)
- [ ] Mobile responsiveness

---

## Phase 5: Presentation Frontend (Astro) — not started

**Stack:** Astro + React islands + TanStack Query + Tailwind CSS (or matching
MUI). Deployed per-club, cross-origin, one build deployed N times with
`PUBLIC_CLUB_SLUG`.

### 5.1 Setup

- [ ] Astro project with React integration
- [ ] Tailwind CSS (or shared design tokens with MUI)
- [ ] TanStack Query for client-side data fetching
- [ ] API client configured for cross-origin calls
- [ ] Auth: login form → Astro API route → Django JWT → httpOnly refresh cookie

### 5.2 Public Site

- [ ] Home page (club news, upcoming races)
- [ ] Race calendar / list (filter by date, club)
- [ ] Race detail page (info, course, results)
- [ ] Results display (by race, by rider, by club)
- [ ] Club pages (info, statistics, officials)
- [ ] Pointscore standings
- [ ] Content pages (`/pages/<slug>/`)
- [ ] News/posts (`/news/`)

### 5.3 Member Portal

- [ ] Login page
- [ ] Personal results history
- [ ] Profile view/update
- [ ] Upcoming races (registered / available)

### 5.4 SEO & Performance

- [ ] SSG for stable pages (content pages, club info)
- [ ] SSR for dynamic data (race results, pointscores)
- [ ] Sitemap generation
- [ ] Structured data (Schema.org for events)
- [ ] Meta tags, Open Graph, Twitter cards

### 5.5 Testing

- [ ] Build verification (no broken links)
- [ ] Lighthouse CI (performance, accessibility, SEO)
- [ ] Cross-browser testing
- [ ] Mobile testing

---

## Phase 6: Integration & Deployment — not started

### 6.1 Backend + Management Apps (same-origin)

- [ ] Multi-stage Dockerfile: Node stage (`pnpm install --frozen-lockfile &&
      pnpm -r build`), copy both `dist` trees into the Python image (today it is
      `python:3.14-alpine` with no Node)
- [ ] `.dockerignore` excludes `node_modules` (verified absent today)
- [ ] Whitenoise serving both SPA builds:
  - `/` → `apps/manage`
  - `/raceday/` → `apps/raceday`
  - `/admin/` → Django admin
  - `/api/` → API
- [ ] `CompressedStaticFilesStorage` (not
  `CompressedManifestStaticFilesStorage` — Vite content-hashes already; the
  manifest storage re-hashes and does **not** rewrite `index.html`, breaking
  asset URLs)
- [ ] SPA catch-all routes ordered after `/admin/` and `/api/`, with
  `404`/`500` handling that does not assume the template layer
- [ ] `STATICFILES_DIRS` includes both build outputs
- [ ] Review `ALLOWED_HOSTS`, `SECURE_*`, `CSRF_TRUSTED_ORIGINS` for one-origin
  operation
- [ ] CI smoke test: `collectstatic` against a real build, verify every
  `src`/`href` in the emitted `index.html` resolves to a collected file

### 6.2 Astro Site (Separate Deploy)

- [ ] Deploy pipeline: one build, deployed N times with different
  `PUBLIC_CLUB_SLUG`
- [ ] Environment variables per instance: `PUBLIC_API_URL`, `PUBLIC_CLUB_SLUG`
- [ ] Custom domain per club (e.g. `wmcc.cabici.net`)
- [ ] Build-time API calls for SSG content (club-scoped)

### 6.3 Production Cutover

- [ ] Final database backup
- [ ] Run `checkconstraints` against a production copy, resolve duplicates
  (`--fix` for the unambiguous cases) before the cutover `migrate` — the
  constraints migration fails on duplicates, and the container runs `migrate` on
  start (see 2.1)
- [ ] Run migrations
- [ ] Deploy Django + management apps (one image, one cutover)
- [ ] Astro site already live (deployed independently)
- [ ] Smoke test all critical paths: public race listings, race-day
  upload/download, management app CRUD, member portal login
- [ ] Monitor (Sentry — already a dependency of `apps/raceday`)
- [ ] **Cutover parity:** confirm the rebuilt race-day app is complete before
  the switch (D1/D2/D4 fixed, A8/A9 honoured, offline behaviour verified on a
  real race); the legacy API surface and DRF token auth are already deleted
  from this branch by then (2.8)

### 6.4 Django Template Cleanup (post-cutover)

- [ ] Remove all Django templates; remove `TEMPLATES` config (except the bare
  minimum for admin/allauth)
- [ ] Remove jQuery/Bootstrap static assets (3.3 MB under `cabici/static/`)
- [ ] Remove template URL patterns and template views (`HomePage` and the
  flatpages middleware already removed in 2.5)
- [ ] Update `INSTALLED_APPS`
- [ ] Decide `forms.py` (port or delete — nothing imports it since Phase 1)

Unreachable template shadowing analysed during Phase 1 (delete in this phase):
`races/templates/` shadows same-named files in `cabici/templates/`, so the app
copies of the pinax-era `account/*` templates, `pagination/*`, `theme_bootstrap/*`
and `_account_bar.html` are unreachable; `races/templates/registration/*` are
unrouted Django auth views.

### 6.5 Documentation

- [ ] API documentation (interactive + guide)
- [ ] Component documentation (Storybook or similar, optional)
- [ ] Deployment guide
- [ ] Developer onboarding
- [ ] User guide
- [ ] Content editor guide (for club officials)

---

## Phase 7: Optimization (Ongoing) — not started

- [ ] Database query optimization (N+1 elimination, indexes)
- [ ] Redis caching for API responses
- [ ] Astro build optimization (image optimization, prefetching)
- [ ] Bundle analysis for the React apps
- [ ] Performance monitoring (Sentry, Lighthouse CI)
- [ ] Security audit
- [ ] Accessibility remediation

---

## Quick Reference: Key Commands

### Backend

```bash
# Run the full suite (canonical runner, uses races/settings/testing.py)
.venv/bin/python bin/runtests.py

# Coverage, with the pyproject.toml gate
coverage run --rcfile=pyproject.toml bin/runtests.py && coverage report

# Quality gates (run before requesting review)
ruff check . && black --check . && mypy races

# Development server / migrations (development settings)
python bin/develop.py runserver
python bin/develop.py makemigrations --check --dry-run
```

Production settings (`bin/production.py`) require `DJANGO_SECRET_KEY` in the
environment — they refuse to start without one, so use `bin/develop.py` for
local work.

### Frontend (pnpm workspaces, from `frontend/`)

```bash
cd frontend
pnpm install                                  # all workspaces
pnpm --filter @cabici/raceday dev             # dev server for one app
pnpm -r build                                 # production builds
pnpm -r test                                  # vitest across workspaces
pnpm --filter @cabici/api-client generate     # regenerate client from schema
```

Package names are tentative until 3.2 lands; the commands are the shape the
monorepo decision implies.

---

*Use this checklist alongside [MODERNIZATION_PLAN.md](MODERNIZATION_PLAN.md);
section numbers match.*
