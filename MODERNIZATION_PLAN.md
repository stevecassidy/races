# Django Application Modernization Plan

> **Status note (2026-12-15).** This document is the strategy and decision
> record for the modernization; the task-level tracker is the single
> [MODERNIZATION_CHECKLIST.md](MODERNIZATION_CHECKLIST.md), whose section
> numbers mirror this document. The *frontend* design here is superseded by
> [REPLANNED_ARCHITECTURE.md](REPLANNED_ARCHITECTURE.md): React `apps/manage` +
> `apps/raceday` (same-origin) plus an Astro presentation site `apps/web`
> (per-club, cross-origin). Accordingly the phase sequence is: Phase 2 backend
> rebuild (2.0–2.8), Phase 3 frontend monorepo, Phase 4 management frontend,
> Phase 5 Astro presentation site, Phase 6 integration & deployment, Phase 7
> optimization. Completed sections (Phase 1, 2.0, 2.1) retain their full task
> lists as the record of what landed; for open work the checklist is the source
> of truth.

## Executive Summary

This document outlines the plan to modernize the Cabici racing application from
its current state (Django 4.2 with jQuery-based templates) to a modern
architecture: Django 5.x backend API, React management and race-day frontends,
and an Astro presentation site. **The work is done on a development branch with
a single production deployment when complete.**

**Development Approach:**
The current production application remains stable while modernization work
happens in parallel on a development branch. Once all phases are complete and
tested, the new version is deployed to production in a single cutover. This
allows more aggressive refactoring without concern for intermediate states.

**Current State (as delivered on `master`):**
- Django 4.2.23
- Python 3.11
- Template-based frontend with Bootstrap 3
- jQuery 3.3.1 with various plugins
- Partial REST API implementation
- Mixed class-based and function-based views
- SQLite dev / PostgreSQL production
- Docker deployment

**State on the `modernization` branch (after Phase 1 + 2.0–2.1, 2026-12-15):**
- Django 5.2, Python 3.14, all versions pinned in `requirements/{base,dev,production}.txt`
- Template views stripped down to `HomePage`; ~61 legacy templates and 3.3 MB of
  Bootstrap/jQuery static assets remain for Phase 6 cleanup
- Legacy REST API in a single `api.py` (token auth, no routers) — **decided
  2026-10-11: scrapped and rebuilt from scratch in Phase 2**, see
  [`MODEL_REVIEW.md`](MODEL_REVIEW.md). The replacement lives in
  `races/apps/cabici/api/` (clubs, races, racecourses, riders, race results,
  pointscores, club roles, user roles, JWT auth), with writes gated by
  club-official permissions
- `services/` layer owns the domain operations (results upload, pointscore,
  officials, exports)
- Rider PII minimised (`year_of_birth` replaces `dob`; phone/email/API keys
  removed) — master-first as `release-2026-12-15`, reconciled here
- PostgreSQL driver + production dependency set in the Docker image
- Black / ruff / mypy / coverage / pre-commit / CI in place; 137 tests

**Target State:**
- Django 5.2 (latest stable), Python 3.14
- API-only backend: versioned DRF API (`/api/v1/`) generated from a published
  OpenAPI contract, plus content endpoints for the presentation site
- React `apps/manage` (replaces the Django template screens) and
  `apps/raceday` (the race-day system, vendored and finished here), served
  same-origin
- Astro `apps/web` presentation site, deployed per club, cross-origin
- Modern authentication (JWT + session for admin only)
- Comprehensive API documentation and a generated TypeScript client
- Improved test coverage
- Modern deployment practices (one Django image serving both React builds;
  Astro deployed independently)

---

## Development Workflow

### Branch Strategy

`modernization` is the **integration** branch. It only moves by merging reviewed
pull requests — no direct commits, from anyone.

```
master (production)
  └── modernization (integration: PRs merged in, never committed to directly)
       ├── chore/phase2.1-model-constraints
       ├── docs/phase2-planning-notes
       ├── feature/phase2.6-race-day-contract
       ├── feature/phase2.4-core-crud
       └── ... one short-lived branch per unit of work
```

**The loop for every change:**

```bash
git checkout modernization && git pull
git checkout -b <type>/<plan-section-slug>   # feature/ | fix/ | chore/ | refactor/ | docs/
# ... small, focused commits ...
ruff check . && black --check . && mypy races && python bin/runtests.py
git push -u origin HEAD                       # open a PR targeting modernization
```

**Key Points:**

- One PR per checklist section, or smaller if the section is large — reviewable
  beats convenient
- The assistant prepares the branch, summarises the diff, and **stops at "ready
  for review"**; the owner reviews and merges
- CI must pass before review is requested; rebase onto `modernization` if it has
  moved; force-push only to your own feature branch
- Branch names reference the plan section so `git log` maps back to the checklist
- `master` remains untouched and production-ready; critical fixes go through a
  `hotfix/*` branch and a PR to `master`
- No need to maintain backward compatibility during development
- Breaking changes are fine **inside a reviewed PR** — review is where the risk
  gets accepted, not at deploy time
- Single merge to master when complete and tested

> History note: Phase 1 and the 2.0 retirement pass (`c6e89b0`) were committed
> directly to `modernization` before this workflow was adopted. From 2.1 onward,
> everything lands as a PR.

### Development Environment

Developers work on short-lived branches cut from `modernization`, with:
- Local Django development server
- Local React development server (Vite)
- SQLite or local PostgreSQL for development
- Freedom to experiment and refactor — nothing reaches `modernization` until the
  PR is reviewed and CI is green

### Testing Strategy

**During Development:**
- Unit tests run on every commit and every PR (CI)
- Integration tests for completed features
- No need to test against production environment

**Before Deployment:**
- Comprehensive integration testing
- Full end-to-end testing
- Performance and load testing
- Security audit
- User acceptance testing (optional)

### Deployment

**Single Cutover Approach:**
1. Complete all phases as merged PRs on the integration branch
2. Full integration testing
3. Merge `modernization` → `master`
4. Deploy to production
5. Monitor and support

**Rollback Plan:**
- Keep previous Docker image
- Database backup before deployment
- Can revert to previous version if needed

---

## Phase 1: Foundation & Django Upgrade

**Goal:** Update Django and dependencies, establish modern patterns, maintain
current functionality.

### 1.1 Django Version Upgrade (Week 1-2)

- [x] Update Django 4.2.23 → Django 5.2
- [x] Update Python dependencies in requirements.txt
- [x] Address deprecation warnings
- [x] Update URL patterns from `re_path` to `path` with converters
- [x] Test all existing functionality
- [x] Update Django REST Framework to latest version

### 1.2 Modernize Dependencies (Week 2-3)

- [x] Remove obsolete packages (frontend being replaced): Bootstrap/jQuery
  libraries, `django-bootstrap-form`, `django-pagination`, `webtest/webob`,
  `pinax-webanalytics`
- [x] Update third-party packages: django-allauth, djangorestframework, gunicorn,
  whitenoise
- [x] Pin all package versions for reproducibility

### 1.3 Code Quality & Standards (Week 3-4)

- [x] Set up pre-commit hooks
- [x] Configure Black for formatting (line-length 120)
- [x] Configure ruff for linting
- [x] Add mypy for type checking (shallow: `check_untyped_defs = false`)
- [x] Run formatters on the codebase
- [x] Add GitHub Actions / CI pipeline; both lint tools exclude
  `races/apps/cabici/migrations/`

### 1.4 Phase 1 Exit Summary (2026-10-11)

Phase 1 is complete. The branch installs and boots from a clean virtualenv, and
CI gates every push to `modernization` and PRs against it with: `ruff`,
`black --check`, `manage.py check`, `makemigrations --check`, `mypy` and the test
suite under `coverage` (floor 42%, measured 44% at exit).

Two structural fixes were needed before any of that worked, because the branch
had been left in a state where **only the original author's virtualenv could run
it**: dangling `bootstrapform`/`debug_toolbar` app registrations for packages
that had been removed from the requirements files, and a `0001_initial` migration
that still imported the deleted `django-geoposition` submodule. See
[MODERNIZATION_CHECKLIST.md](MODERNIZATION_CHECKLIST.md) → "Phase 1 Exit Notes"
for the full list of fixes, the verification commands, and the debt carried into
Phase 2 (including the unresolved `TIME_ZONE` question).

**Definition of done for Phase 2 entry:** nothing outstanding. Phase 2 was
replanned as a result of this review: it starts at **2.0 Retirement** and
rebuilds the API rather than extending `api.py` — see
[`MODEL_REVIEW.md`](MODEL_REVIEW.md).

---

## Phase 2: Backend API Rebuild

**Goal:** Replace the ad-hoc API with a complete, documented, contract-first REST
API built on the existing models — and retire the subsystems that no longer
match how the application is used. Task tracking for this phase lives in
[MODERNIZATION_CHECKLIST.md](MODERNIZATION_CHECKLIST.md) §2; the numbering is
identical.

**Decision (2026-10-11): the existing `api.py` is scrapped, not adapted.**
It was assembled ad-hoc to support specific jQuery front-end capabilities and is
idiosyncratic in ways a typed React client cannot absorb: per-view query
vocabularies instead of filters (`?select=future`, `?count=N`, `?prefix=`), three
different meanings of `rider`/`riderid` across serializers, `fields='__all__'`
writes, an unpermissioned and non-transactional result uploader, no schema, no
versioning, no refresh auth, and 5 of 13 models unexposed. Adapting it would
touch ~100% of the file while inheriting every inconsistency.

**The race-day client is in-house, and it moves in.** The race-day entry
application is the app's **only way to add riders**, and the client deployed
today is the React app — the Angular app it replaced has been retired from
production. The React app lives in its own repo
(`stevecassidy/cabici-raceday-react`), is **unfinished and predates the
server-side work**, and is what gets **vendored into this repo** (Phase 4.7)
and finished here; both React builds then deploy **same-origin** (Django serves
them).

**No legacy compatibility constrains the new stack.** Production remains on
`master` — its legacy `api.py` keeps serving the deployed race-day client until
the single cutover — so `modernization` is free to design the API cleanly for
the apps being built here, and the whole collection (new API, `apps/manage`,
`apps/raceday`, Astro site) cuts over together when complete (Phase 6). The
legacy `api.py` and DRF token auth therefore need **no** staying power on
`modernization`: both are deleted as soon as the new API covers the surface
(2.8).

Reading the actual clients produced the review's most valuable findings, and the
briefing corrected their severity:

- **D1/D2 are defects in the React app against the legacy `api.py`** (it sends
  `newriders` where the server reads `riders`, and maps downloads by
  `entry.rider` where the server returns a display string). They are
  fix-on-finishing work once the app is in-repo (4.7), and the new API uses the
  correct keys natively.
- **A9 is the one live production bug:** `api.py:821` compares `grade_change` to
  `"y"` while **both** clients send a boolean, so in-race grade changes have
  never applied in production. **Fixed in 2.1.**
- **D3's server half is real regardless of client:** the upload endpoint had no
  permission class and no transaction. **Fixed in 2.1**; 2.6 settles the
  overwrite contract: every upload replaces the race's results (repeat saves are
  the point), and the client confirms before overwriting results it did not
  produce.
- **A8 is now part of 2.6:** the React app already ships a manual at-the-track
  membership verification flow sending `verifiedMemberDate`, and the server
  ignores it entirely. With the AusCycling categories and the JustGo import
  merged from `master`, there is now a membership model to verify against, so
  (owner decision, 2026-12) the race-day upload carries a verified membership
  (client-chosen category + expiry) and stamps it `last_validated` with
  `source = raceday`. Provider-API verification stays deferred.

This is also why the API is contract-first with a **generated** client:
hand-maintained wire formats across two repos, with every layer mocking the layer
beneath it, is exactly how D1 survived both test suites.

**Domain context** (owner briefings, 2026-10-11) — none of it visible from the
server code alone, all of it reflected in the plan below:

- The **ingest pipelines are out of date** (club scrapers, iCal ingestion,
  historical imports). Nothing is maintained there. → deleted in 2.0
- **AusCycling membership polling has been withdrawn**, pending a new API
  provider. → deleted in 2.0; membership redesign deferred
- **WMCC is the only client club**, and the pointscore is a WMCC-specific thing —
  which is why its scale was hardcoded. → configurable in 2.1 (A1)
- **Membership categories must be redesigned** around AusCycling's new membership
  system. → categories settled in 2.1 (A2); provider integration deferred
- **The race-day client is an in-house React app**, and it is being brought into
  this repo. → Phase 4.7

Full evidence — nine model defects (A1–A9), four client/contract defects (D1–D4),
nine integrity gaps (B1–B9) and twelve structural findings (C1–C12):
[`MODEL_REVIEW.md`](MODEL_REVIEW.md).

**Sequencing rationale:** retire first (it shrinks every later estimate), then
harden the models (the API surface follows the domain, and A1/A2/A8 change API
responses if deferred), then design the contract with both clients' shapes as
inputs, then build the rest; the race-day app is vendored once the contract it
must speak is designed (Phase 3/4).

### 2.0 Retirement Pass — ✅ complete

Delete before rebuilding. Landed as `c6e89b0` on `modernization` plus
`chore/phase2.0-finish-retirement`, which finished the part the first commit
missed. **3,463 Python lines removed** (3,037 + 426), 11 dependencies, 7 VCR
cassettes, 7 model fields.

- [x] **Ingest pipelines** — `races/ingest/` entirely (lacc, penrith, waratahs,
      csvingest = 384 lines) and the commands `ingest`, `csvingest`,
      `harvestclubs`, `loadusers`, `wmccimport` (645 lines)
- [x] **Withdrawn AusCycling polling** — `auscycling.py` (169),
      `validate_memberships.py` (136), `Club.validate_membership()` (~70 lines in
      `models.py`), and the fields `Club.auscycling_client_id` / `_client_secret`
      / `_club_id`, `Membership.last_validated` / `validation_error`
      *(also closes **C9**, the plaintext secret)*
- [x] **`Race.load_excel_results()`** + its 4 tests *(closes **A5**, **A6**)* —
      `c6e89b0`
- [x] **Dead import/parse paths in `usermodel.py`** — `save_rider()`
      (unregistered Strava callback), `parse_img_members()` + `IMG_MAP`,
      `RiderManager.update_from_tidyhq_spreadsheet()` and its helper
      `find_user()`, `RaceResult.pointscores()` *(closes **A4**)* — **finished on
      the branch: these were reverted by a stray `git checkout -- .` and never
      re-applied before `c6e89b0`**
- [x] **Dead schema** — `RacePrototype`, `Club.icalurl`, `Club.icalpatterns`
      *(closes **C4**)*
- [x] **Orphaned ingest helpers** — `Club.ingest_race_list()` (lost its only
      caller when `ingest_by_module` went) and
      `RaceCourseManager.find_location()` (called only from there)
- [x] **Now-empty managers** — `ClubManager` and `RaceCourseManager` collapsed to
      `pass` and then removed entirely; Django's default manager suffices, and
      `makemigrations --check` confirms no migration is required
- [x] **Unreachable export views** in `views.py` — `club_riders_csv_view`,
      `ClubRidersExcelView`, `RaceSummarySpreadsheet`: all three already unrouted
      on this branch, and the React client fetches riders as JSON, never XLS
- [x] **Dead tests and fixtures** — `tests/testingest.py`, `imgsampledict.py`,
      the 7 VCR cassettes in `fixtures/vcr_cassettes/` *(closes **A7**)*
- [x] **Dependencies** — `base.txt` is now Django, djangorestframework,
      django-allauth, django-anymail, tzdata, setuptools. Dropped: `icalendar`,
      `ngram`, `beautifulsoup4`, `requests`, `vcrpy`, `pytz`,
      `python-dateutil`, `pyexcel`, `pyexcel-xls`, `openpyxl`,
      `django-cors-headers`
- [x] **Keep, relocate into `services/`** (real domain rules) — done in the C2
      slices: `PointScore.score()`/`tally()`/`recalculate()`,
      `Race.tally_pointscores()`, `fix_small_races()` (`services/pointscore.py`);
      `Club.allocate_officials()`/`promotion()`/`performancereport()`,
      `Rider.classification()` (`services/officials.py`)

**Success Criteria — met:** 3,463 fewer Python lines; `manage.py check`,
`makemigrations --check` and the suite green with the dead tests removed (45
tests, 1 pre-existing skip); no reference to any retired module remains in
`races/`.

> **Process correction.** The first version of this section claimed every
> dropped dependency was "verified used only by code deleted in this pass". That
> was false for `ngram` (still imported by the *kept* `find_location()`) and for
> `bs4` (the `usermodel.py` deletions had been silently reverted). Both surfaced
> as CI failures on undeclared modules, hidden locally because the packages
> lingered in `.venv`; the owner restored them to unblock CI. The dead code is
> now genuinely gone, so both go back out — and verification is by
> **pristine-environment install**, not grep reasoning: 38-package dev venv → 45
> tests OK, 18-package prod venv → `check` clean.

### 2.1 Model Hardening — ✅ COMPLETE (pre-deploy constraint check outstanding)

Prerequisite for serializers. Referenced items are the findings in
[`MODEL_REVIEW.md`](MODEL_REVIEW.md). Merged as PR #33 (C8/C11/A3 completion) on
top of the earlier slices (`fix/phase2.1-pointscore-config`,
`fix/phase2.1-membership-categories`, `fix/phase2.1-grade-change`,
`refactor/phase2.1-merge-models`, and the three C2 service slices).

**Defects (A4–A7 gone with 2.0):**
- [x] A1: `PointScore.score()` reads its own `points` / `smallpoints` /
      `smallthreshold` / `participation` fields instead of the hardcoded WMCC
      constants. Defaults reproduce the legacy output exactly. **Left undone
      deliberately:** the tiny-field rule (`< 6` riders, winner gets 3) has no
      config field and is now `TINY_RACE_FIELD`/`TINY_RACE_POINTS` constants —
      decide whether to make it configurable before a second club onboards
- [x] A1b: deleted `PointScore.method` — migration `0018`
- [x] A2: **categories adopted and migrated.** The stored set is now the
      AusCycling naming — `Ride`, `Club`, `Race`, of which `Club` and `Race`
      entitle the holder to race and `Ride` does not. A single migration
      (`0019`) corrects the inverted choices tuple **and** re-maps stored rows:
      `race`→`Race` (6,076) and `ride`+`non-riding`→`Ride` (116+96), forward and
      reverse both verified against a copy of the development database. Adds
      `Membership.allows_racing` plus `RACING_CATEGORIES`
- [x] A3: fixed `Race.get_absolute_url()` / `Rider.get_absolute_url()` — they
      reversed retired template names, so the admin "View on site" shortcut
      500'd. They now point at the API detail resources (`race-detail`,
      `rider-detail`, keyed on `Rider.id` per C7), with tests (PR #33)
- [x] **A9: the one live production bug** — `api.py:821` compares
      `entry["grade_change"] == "y"` while both clients send a JSON boolean.
      Fixed: `_truthy()` accepts the boolean (and the legacy `"y"`), and the
      serializer now exposes `grade_change` as `grade != usual_grade` so a
      download no longer resets it to `false`

**Membership — partly deferred pending the AusCycling provider spec
(2026-10-21; revised 2026-12):** race-day verification (A8) is now in 2.6 —
see the contract. Still deferred: membership as a resource,
`Rider.current_membership`/C10, verification semantics). With no authoritative
source of membership data there is nothing to verify against, so building the
storage and API now risks rework when the provider's data model lands. Settled
and staying: the `Ride`/`Club`/`Race` categories (A2). When the spec lands:
capture the provider category set, define the `MembershipSource` seam, and never
re-introduce a model field holding a provider client secret (C9).

**Database integrity (additive migrations `0020`, `0021`):**
- [x] `UniqueConstraint` on `Club.slug`, `ClubRole.name`,
      `Membership(rider, club, category, date)`, `ClubGrade(rider, club)`,
      `UserRole(user, club, role)`, `PointscoreTally(pointscore, rider)`
- [x] Replaced the `ClubGrade.save()` Python uniqueness override with the
      constraint
- [x] Bib-number uniqueness that actually fires: `UniqueConstraint` with
      `condition=Q(number__isnull=False)`
- [x] `Index` on `Race(date, status)` and the pointscore ordering columns
- [ ] **Before deploy:** run `python manage.py checkconstraints` against a
      production copy (read-only; non-zero exit if any) and resolve the reported
      duplicates — `--fix` handles the unambiguous Membership/UserRole/ClubRole
      cases, the rest need a human decision. The development fixtures are
      verified clean

**Structure (shapes the API):**
- [x] C1: merged `usermodel.py` into `models.py` and deleted the former — the
      six function-level circular imports are gone. No migration required
- [x] C2: domain operations extracted into `services/` — `results.py`
      (race-day upload owns the transaction and the race row lock, returns a
      typed `ResultUpload`; rejected payloads 400 not 500), `pointscore.py`,
      `officials.py`, `exports.py` (data-only row builders). **C2 is complete**
- [x] **C3:** one `user_is_club_official(user, club=None)` rule for every write —
      an official of the club that owns the object, or a superuser; reads open;
      a User with no Rider is denied rather than 500. `ClubOfficialPermission`
      applies it to every v1 ViewSet (PR #32); global/unowned resources (Club,
      RaceCourse, ClubRole) allow any club official; create/update payloads are
      bound to their club per-view (RaceResult via `race`, UserRole via `club`)
- [x] **C5/C6:** `Race.grading` is a JSON list; `RaceResult.place` uses NULL for
      unplaced (upload maps client `0` to NULL); `Rider.commissaire` drops its
      `"0"` sentinel. Migration `0022` rewrote stored values. The `dob` sentinel
      question is moot: the field itself is gone with rider data minimisation
      (see below)
- [x] **C8:** `Membership`/`ClubGrade` post_save/post_delete signals touch
      `Rider.updated`, so delta sync is correct for every writer; the v1 API
      exposes `updated` on riders plus a `?changed=<unix-ts>` filter for delta
      sync (PR #33)
- [x] **C11/C12:** `officials_with_counts` is one annotated query;
      `Club.grade()` and `PointScore.tabulate()` are prefetch-friendly;
      `Club.statistics()` returns counts only; `recalculate`/`tally_race` batch
      their per-result lookups (field sizes, promotion windows — wins counted in
      the rider's **current** grade over a 365-day window, A-grade exempt — and
      tallies) into a handful of queries, with a query-count regression test
      (PR #33)

**Rider data minimisation (master-first, 2026-12-15):** production held PII the
club does not need — `dob`, `phone`, `email` on every rider plus API keys. The
change shipped to `master` first as `release-2026-12-15` (PR #30) and was
reconciled into `modernization` (PR #29): `year_of_birth` replaces `dob`,
`postcode` kept, API keys removed, inbound `dob`/`phone` keys silently ignored
on upload (year extracted from `dob`). Migrations renumbered `0023`/`0024` on
`modernization`.

**Success Criteria:** all tests pass plus new tests for each fix;
`makemigrations --check` clean; constraints verified against a copy of
production data before deploy; no model method performs network or filesystem
I/O.

### 2.2 API Contract & OpenAPI Design

Replaces the old "map current views to endpoints" task — the old views are going
away, so resources are derived from the domain instead. **One contract, designed
for the React apps**, with the generated client (3.2) as the only sanctioned way
to talk to it. There is no legacy client to keep compatible: the deployed
race-day client is served by `master`'s `api.py` until the single cutover, and
the race-day endpoints get their own implementation section (2.6) with a clean
contract for the rebuilt apps.

Decisions carried here:

- Resources enumerated from the domain, not the legacy views: clubs,
  racecourses, races, riders, memberships, club roles, user roles, club grades,
  race staff, race results, pointscores, pointscore tallies, users/auth — plus
  content pages and posts for the Astro site (2.5)
- One public identifier per concept (rider = `Rider.id` everywhere; the old API
  used `Rider.id`, `User.id` and a display string interchangeably)
- Explicit read and write shapes per resource; no `fields='__all__'`
- `django-filter` FilterSets replace the legacy per-vocabulary query params
- Domain operations as explicit actions (`POST /api/v1/pointscores/{id}/recalculate/`
  landed; the pattern serves later bulk/allocation endpoints)
- OpenAPI schema served at `/api/v1/schema/` with interactive docs at
  `/api/v1/docs/` (drf-spectacular)
- Public read endpoints for the presentation site use explicit club-prefixed
  collections in v1 (`/clubs/<slug>/...`); global collections such as
  `/races/` are deliberately deferred. Member portal endpoints (`/me/`,
  `/me/results/`) are specified in [`docs/api-contract.md`](docs/api-contract.md)
  and converge with the existing `/auth/me/` bootstrap endpoint

**Status:** the initial v1 slice is live (clubs, races, racecourses, riders,
race results, pointscores, club roles, user roles; filters, actions, schema,
contract tests in `tests/test_api_contract.py`). Remaining resources, the
public/member endpoint design and the generated-client parity test are open —
see [checklist 2.2](MODERNIZATION_CHECKLIST.md).

**Success Criteria:** written contract covering 100% of the operations both
clients need; club scope and deferred global-collection policy recorded;
OpenAPI spec committed and served; generated TS client compiles in both apps;
the contract test fails if either side drifts.

### 2.3 Authentication & Authorization

Same-origin for the management apps (Phase 3 decision) removes a whole category
of work here and adds a few specific tasks; the Astro site is the one
cross-origin consumer and gets a narrow keep-list.

Decisions:

- **Local accounts only** for the initial rollout; session auth stays for
  `/admin/`; social/OAuth deferred as a separate slice if ever needed
- **JWT via `djangorestframework-simplejwt`:** access + refresh endpoints,
  rotation and blacklisting. **Token storage settled by same-origin:** access
  token in memory, refresh token in an **httpOnly SameSite cookie**
  (`api_refresh_token`); cookie-authenticated refresh/logout writes are
  CSRF-protected. Bearer-in-`localStorage` is off the table for the management
  apps
- **Astro (cross-origin):** public endpoints unauthenticated; member endpoints
  `Authorization: Bearer <access>`; the refresh flow runs through Astro API
  routes which set the httpOnly cookie
- **CORS deleted entirely** for the same-origin rollout (not scoped): no
  `corsheaders` app, middleware or `CORS_*` settings remain; the Astro keep-list
  is the only CORS configuration that may return, in `REPLANNED_ARCHITECTURE.md`
- **One permission rule for every write (C3):** official of the owning club or
  superuser, via `ClubOfficialPermission`; reads open for public resources,
  authenticated for member resources
- **DRF token auth deleted with `api.py`** (2.8) — neither React app needs it;
  both use JWT from day one
- **allauth links must resolve into the SPA:** password reset and email
  confirmation are absolute template links today; needs allauth URL/adapter
  config
- **Flatpages removed (2026-12):** the backend is API-only, so the `/` flatpage
  home page was dropped rather than ported; `/` redirects to the v1 API root
  and club/site content lives in the 2.5 `ContentPage` resource

**Status:** JWT foundation, register/reset/profile endpoints, logout + refresh
hardening, cookie storage and the CORS deletion have all landed; the v1 `/me/`
handles no-Rider users without 500. Unknown email gets a neutral 200 (a 401
would allow account enumeration — owner review decision, PR #48), the allauth SPA links and
the Astro flow remain — see [checklist 2.3](MODERNIZATION_CHECKLIST.md).

**Success Criteria:** every auth endpoint tested, including the failure paths
that currently 500; no CORS configuration for same-origin consumers; password
reset works end-to-end for the local-account flow.

### 2.4 Core CRUD Implementation

Complete the v1 API over all domain resources on the landed `api/` package.
Target structure as it grows (the landed code is flat —
`api/{views,serializers,filters,permissions,urls}.py`):

```
races/apps/cabici/
  models.py                  # merged domain models (2.1)
  services/                  # domain operations (2.1)
    __init__.py
    results.py               # race-day upload
    pointscore.py            # tally / recalculate (batched)
    officials.py             # allocation
    exports.py               # member CSV, rider/race summary rows
  api/
    __init__.py
    urls.py                  # explicit route map = the contract
    pagination.py
    permissions.py           # club-official rule (C3)
    filters/                 # per-resource modules, re-exported from __init__
    serializers/             # one module per resource, read/write split
    views/                   # club.py, race.py, rider.py, membership.py,
                             # results.py, pointscore.py, auth.py + base/root
```

The v1 routes stay a hand-written explicit map in `api/urls.py`: DRF's
`DefaultRouter` was considered for 2.4 and deliberately dropped (2026-12) —
it cannot express the club-prefixed nesting
(`clubs/{slug}/races/{race_pk}/results/`) without a third-party nested
router, and the explicit map is auditable line-for-line against
`docs/api-contract.md`.

Work outstanding (landed state and details in
[checklist 2.4](MODERNIZATION_CHECKLIST.md)): remaining resource ViewSets.
The package split (`api/views/`, `api/serializers/`, `api/filters/`) landed
2026-12 with the explicit URL map kept as-is.

**Status:** the eight shipped ViewSets are explicit-field serialized, filtered,
schema-annotated and write-permissioned via `ClubOfficialPermission` (PR #32).
Club scoping landed as club-prefixed routes (2026-12): club-owned collections
live under `/api/v1/clubs/{club_slug}/`, race results nest under the owning
race, unknown slugs and cross-club object IDs are 404s, and writes take their
club/race from the URL. `clubs`, `racecourses` and `club-roles` stay global,
and no global `/races/` or `/pointscores/` routes are promised. Riders are
intentionally global at `/api/v1/riders/` for cross-club race-day entry and
licence verification (`docs/api-contract.md`). Pagination (200 default,
1000 max, page envelope on every list) and the read/write serializer split
landed (2026-12); pointscore recalculate runs atomically.

**Success Criteria:**
- All CRUD operations available via API with tests for permissions, filtering,
  pagination and error shapes
- No endpoint reachable by an unauthenticated write; no 500s on expected client
  errors (400/401/403/404/409 instead)
- >80% coverage on `api/` and `services/`

### 2.5 Content Management API (New)

The Astro presentation site (Phase 5) needs club-editable content: pages and
news posts, authored in the management app and rendered by Astro. This slice
adds the models and endpoints; the editor UI is 4.6 and the rendering 5.2.

- `ContentPage`: `club` (FK, nullable for global pages), `slug`, `title`,
  `content` (Markdown), `status` (`draft`/`published`), timestamps; slug unique
  per club and among global pages — the successor to Django flatpages (see 2.3
  flatpage disposition)
- `Post`: same plus `excerpt`, `featured_image` (URL), `author` (request user)
- Club-prefixed, slug-addressed endpoints (`/api/v1/clubs/<club>/pages/<slug>/`,
  `/api/v1/clubs/<club>/posts/<slug>/`) plus flat site-wide pages
  (`/api/v1/pages/<slug>/`); drafts and scheduled content hidden from the
  public; writes club-official only (C3), global pages superuser only

**Status (2026-12):** models, admin and endpoints landed; Django flatpages
removed outright (nothing ported). The editor (4.6) and rendering (5.2) remain.

See [checklist 2.5](MODERNIZATION_CHECKLIST.md) for the task list.

### 2.6 Race-Day Contract Implementation

The race-day upload/download path, designed cleanly for the rebuilt apps — the
whole stack cuts over together (Phase 6), so there is no legacy shape to
preserve. **Contract:** [`docs/api-contract.md` § Race-day
contract](docs/api-contract.md#race-day-contract-26) (designed 2026-12).
Owner decisions (2026-12): club-prefixed paths; uploads always overwrite;
membership verification in the upload with a client-chosen category;
tombstones for deleted riders.

- **Upload endpoint** `POST /api/v1/clubs/<slug>/races/<id>/results/upload/`:
  atomic, row-locked, club-official only — the service half landed in 2.1
  (`services/results.py`); typed payload with `newriders[]` (idempotent by
  name + licence), `updatedriders[]` and `entries[]`; returns `ridermap`,
  coded `errors[]`, `deleted`, `created`, `results_count`,
  `results_uploaded_at`
- **Overwrite:** every upload replaces the race's results so officials can
  save repeatedly; the client warns and confirms (from `results_count` /
  `results_uploaded_at`) before overwriting results it did not produce
- **Race-day membership verification (A8):** a rider record may carry
  `membership {category, date, club_slug?}`; the server updates or creates the
  membership, sets `last_validated` and `source = raceday`
- **Download endpoint** `GET /api/v1/clubs/<slug>/races/<id>/entries/`:
  entries keyed by `rider_id`, `grade_change` derived, plus
  `results_count` / `results_uploaded_at`
- **Rider sync feed** `GET /api/v1/riders/sync/?updated_after=<iso8601>`:
  cursor-paginated by `(updated, id)`, full rider shape incl. grades and
  current membership, `server_time` watermark, tombstones for deleted/merged
  riders (`410` past retention); replaces `?changed=` on `/riders/`
- **Model changes:** `Race.results_uploaded_at`, `Membership.source`,
  `RiderTombstone`
- Client-side D1/D2/D4 fixes and HTTP-boundary regression tests land with the
  vendoring (4.7)

**Delivery:** three PRs — (1) contract doc, (2) upload + download +
membership verification, (3) rider sync feed + tombstones. **All three landed
(2026-12).**

**Success Criteria:** race-day operations served by `api/views/results.py` (not
the legacy module); offline behaviour preserved; repeat uploads idempotent;
every contract rule covered by an HTTP-level test.

### 2.7 API Documentation

- `drf-spectacular` generating OpenAPI 3.x from annotations — schema serves at
  `/api/v1/schema/` with zero errors and every operation annotated; Swagger UI
  at `/api/v1/docs/`
- Postman collection generated from the schema
  (`bin/generate_api_docs.py` → `docs/cabici-api-v1.postman_collection.json`)
- Usage guide covering auth flow, filtering, pagination, error envelope and
  the race-day endpoints — `docs/api-developer-guide.md`. Bulk export endpoints
  are not part of v1 yet (`services/exports.py` only). The generated TypeScript
  client is **not** part of 2.7 — it is phase 3.2, regenerated from the final
  spec once the frontend monorepo exists

**Status (2026-12): landed on `feature/phase2.7-api-docs`.**

**Success Criteria:** interactive docs; every endpoint documented with examples.

### 2.8 Test Suite Rebuild & Retirement of `api.py`

- Per-resource endpoint tests (CRUD, filters, pagination, permissions, errors);
  service-layer tests for upload, bulk create, allocation, recalculation;
  content API tests; auth failure-path tests
- Achieve >80% coverage; `fail_under` in `pyproject.toml` raised to 80 (measured
  86% after the legacy retirement; `api/` and `services/` are at 89–100%)
- **Delete `races/apps/cabici/legacy_api.py`** and its hand-wired URL pairs in
  one commit, once the new package covers the surface. No shim, no dual-running —
  nothing on this branch needs the legacy module; production keeps the `master`
  copy until cutover. DRF token auth (`rest_framework.authtoken`,
  `TokenAuthentication`) is deleted in the same step, as is the legacy
  `SAVE_RESULT_UPLOADS` debug dump. The generated-TS-client contract test moves to
  **3.2**, where the client exists (same correction as 2.7)
- Known surface note: the legacy flat `racestaff` routes are retired with it;
  race-staff allocation stays in `services/officials.py` + admin until the
  management app needs a v1 collection (no placeholder promised)

**Status (2026-12): landed on `feature/phase2.8-retire-legacy-api`** — 160 tests
pass, coverage 86% with `fail_under = 80`, `legacy_api.py` and token auth gone.

**Success Criteria:** all tests passing, >80% coverage enforced in CI, `api.py`
gone.

---

## Phase 3: Frontend Monorepo Setup

**Decision (2026-10-11): both React apps live in this repository**, under a
`frontend/` workspace root. This supersedes the previous recommendation here
(*"separate repository for maximum flexibility"*). "Separate repository" was
written when the only frontend was the Django template layer; the D1/D2 defects
are the direct product of that split — two repos hand-maintaining one wire
format, with every layer mocking the layer beneath it, so neither test suite
could see the mismatch. A monorepo with a schema-generated client makes that
class of bug uncompilable.

**Layout:**

```
frontend/
  package.json            # pnpm workspaces root
  pnpm-lock.yaml
  packages/
    api-client/           # GENERATED from the Django OpenAPI schema (2.2/2.7)
    ui/                   # shared components, added when a second consumer needs it
  apps/
    manage/               # new React app replacing the Django template views
    raceday/              # vendored from stevecassidy/cabici-raceday-react (4.7)
    web/                  # Astro presentation site (Phase 5)
```

**Deployment topology — DECIDED (2026-10-11, revised 2026-10-23): same-origin for
the management apps.** Django serves the `apps/manage` and `apps/raceday` builds
via WhiteNoise (Phase 6); the Astro site deploys separately per club,
cross-origin (Phase 5/6.2). Rationale for same-origin: no CORS to configure or
reason about for the management apps; httpOnly cookie + CSRF auth; one image,
one cutover; WhiteNoise already in use. The split stays open later because the
apps are already separate build outputs.

**Kept deliberately separate:** `apps/manage` and `apps/raceday` remain two
deployables. Race day is high-stakes, offline-first and used by volunteers on
tablets; merging it into the club SPA would put that reliability in the same
release train as routine feature work.

Tasks (workspace/tooling, `api-client`, deferred `ui`, app scaffolds) are
tracked in [checklist 3.1–3.4](MODERNIZATION_CHECKLIST.md): pnpm workspaces root,
Node pinned, shared TS/ESLint/Prettier configs, frontend CI with path filters,
generated client package, and the `apps/manage` + `apps/web` scaffolds.
(The `.devcontainer` was removed during Phase 3 — it was not used in practice;
Node is pinned via `frontend/.nvmrc` + the `packageManager` field instead.)

**Success Criteria:** both React apps build and test green in this repo's CI;
one shared generated client; no hand-written API types left in either app.

---

## Phase 4: Management Frontend (React)

**Stack — fixed by the app already in production:** React 18 + TypeScript +
Vite + **Material UI** + Emotion (settles the "Tailwind or MUI" question in
favour of MUI; the vendored race-day app already uses it) + React Router 6 +
React Hook Form + Vitest. Axios is replaced by the generated
`packages/api-client` for all API calls. **TanStack Query** to add —
`apps/raceday` hand-rolls pagination, `localStorage` caching and delta merge;
that is precisely server-state management. Introduce it in `apps/manage` first
and retro-fit `apps/raceday` only where it helps the offline path.

Feature slices (setup & auth, club management, race management, rider
management, results & pointscores, content editor, testing & quality) are
tracked in [checklist 4.1–4.8](MODERNIZATION_CHECKLIST.md).

### 4.7 `apps/raceday` — Vendor & Integrate

The React client — since the Angular app's retirement the deployed race-day
system — moves into this repo and is finished here. Production keeps running
`master` until the single cutover, so the rebuild carries no compatibility
pressure: the API is designed cleanly and the app is reworked onto it, and its
D1/D2 defects are cheap to fix precisely *because* they are in-repo and
testable against the real API.

| Source | Target |
|---|---|
| `stevecassidy/cabici-raceday-react` — Vite + React 18 + TS + MUI + pnpm, Vitest (23 tests), PWA/offline, Sentry | `frontend/apps/raceday` |
| generated from the OpenAPI schema (2.2/2.7) | `frontend/packages/api-client` |

Mechanics and fixes tracked in
[checklist 4.7](MODERNIZATION_CHECKLIST.md):

- Vendor by **source copy** (DECIDED 2026-12-30, supersedes the earlier
  `git subtree add` recommendation): upstream
  `stevecassidy/cabici-raceday-react` remains the production deployment, and
  future upstream changes are re-synced by copying again. The D1/D2 provenance
  evidence lives in MODEL_REVIEW.md, so in-repo blame history is not required.
  Landed as a copy of upstream `main` @ `7fb7ab9` into `frontend/apps/raceday`
  (Phase 3 placeholder removed), with `package.json` adapted to the workspace
  (`@cabici/raceday`; root `packageManager` + `.nvmrc` govern)
- **Mount on a subpath** (`/raceday/`) — required by same-origin and **not
  configured today**: no `base` in `vite.config.ts`, no `basename` on
  `BrowserRouter`, a catch-all `<Route path="*">`, and a PWA service worker
  whose scope must be narrowed to the subpath
- **D1:** app sends `newriders`, `api.py:654` reads `riders` → rider creations
  silently dropped, HTTP 200. **D2:** app maps entries by `String(entry.rider)`
  where the API returns a display string (ID is `riderid`) → downloads always
  empty. **D4:** server `errors[]` discarded by `EntryService.uploadEntries()`.
  All three get regression tests through the **real HTTP boundary** — their
  absence is why D1/D2 survived both suites
- Migrate the app off `AUTH_HEADER_PREFIX = 'Token'` and its `localStorage`
  token storage (2.3)
- Carry over `PROJECT_CONTEXT.md` (the app's design record)

**Success Criteria:** both apps build and test green in this repo's CI; D1–D4
closed with regression tests; one shared generated client; offline contract
preserved.

---

## Phase 5: Presentation Frontend (Astro)

The public-facing club site, rebuilt per
[REPLANNED_ARCHITECTURE.md](REPLANNED_ARCHITECTURE.md): **Astro + React islands +
TanStack Query + Tailwind CSS (or matching MUI)**, deployed per club — one
build deployed N times with `PUBLIC_CLUB_SLUG` (e.g. `wmcc.cabici.net`),
cross-origin against the Django API with the CORS keep-list.

- **Public site:** home (club news, upcoming races), race calendar and detail
  with results, club pages, pointscore standings, content pages and posts from
  the Content API (2.5), with SSG for stable pages and SSR for dynamic data,
  sitemap + Schema.org structured data
- **Member portal:** login via Astro API route → Django JWT → httpOnly refresh
  cookie; personal results history; profile view/update
- **SEO & performance:** Lighthouse CI, build verification, cross-browser and
  mobile testing

Tasks tracked in [checklist 5.1–5.5](MODERNIZATION_CHECKLIST.md).

**Success Criteria:** public site renders from the Content/v1 APIs with no
Django template involvement; per-club deployment works from one build.

---

## Phase 6: Integration & Deployment

**Architecture: same-origin for the management apps (DECIDED), Astro separate.**

```
Docker container (python:3.14-alpine, multi-stage)
  ├── node stage: pnpm install && pnpm -r build  → frontend/apps/*/dist
  └── python stage: collectstatic + gunicorn
        ├── /            → apps/manage (SPA index.html via a catch-all view)
        ├── /raceday/    → apps/raceday (vendored entry app, SW scoped to subpath)
        ├── /admin/      → Django admin (session auth)
        ├── /api/        → DRF (/api/v1/)
        └── /static/     → WhiteNoise, both builds' hashed assets

Astro apps/web — separate deploy, one build per club instance
```

No CORS for the management apps, one Django image, one cutover. The split stays
available later because the apps are already separate build outputs.

**Build & packaging work this decides** (tasks in
[checklist 6.1](MODERNIZATION_CHECKLIST.md)):

- **Multi-stage Dockerfile.** Today it is `python:3.14-alpine` with no Node:
  add a `node` stage that runs `pnpm install --frozen-lockfile && pnpm -r
  build`, and copy the `dist` outputs into the Python image
- **`.dockerignore` must exclude `node_modules`** — verified absent today;
  without it the build context carries every sibling app's dependencies
- **Resolve the static-storage/manifest trap ⚠️.** Vite emits content-hashed
  filenames; `CompressedManifestStaticFilesStorage` re-hashes them and rewrites
  references inside collected CSS/JS **but not inside `index.html`** (served as
  a template), so asset URLs break. Manifest hashing adds nothing for
  already-fingerprinted files → use
  `whitenoise.storage.CompressedStaticFilesStorage` (compression, no rewriting)
- **CI smoke test for exactly that trap:** run `collectstatic` against a real
  frontend build and assert every `src`/`href` in the emitted `index.html`
  resolves to a collected file
- **SPA catch-all routing** for both apps, with the admin/api paths ordered
  before it, plus `404.html`/`500.html` handling that does not assume the
  template layer
- `STATICFILES_DIRS` gains both builds; `ALLOWED_HOSTS` / `SECURE_*` /
  `CSRF_TRUSTED_ORIGINS` reviewed for one-origin operation

**Cutover** (checklist 6.3): final database backup; run `checkconstraints`
against a production copy and resolve duplicates **before** the cutover
`migrate` (the constraints migration fails on duplicates, and the container
runs `migrate` on start — 2.1); deploy the one image; smoke test public race
listings, race-day upload/download, management CRUD and member login; monitor
(Sentry).

**Cutover parity, not a separate gate:** before the switch, confirm the rebuilt
race-day app is complete — D1/D2/D4 fixed, A8/A9 honoured, offline behaviour
verified on a real race. The legacy `api.py` surface and DRF token auth are
already deleted from this branch by then (2.8).

**Template cleanup (post-cutover, checklist 6.4):** remove all Django templates,
the 3.3 MB of Bootstrap/jQuery static assets, template URL patterns and views,
(`HomePage` and the flatpages middleware are already gone, 2.5); keep the bare minimum of `TEMPLATES`
for admin/allauth. Reachability analysis from Phase 1: `races/templates/` (a
`TEMPLATES DIRS` entry) shadows same-named files in
`races/apps/cabici/templates/`, so the app copies of the pinax-era
`account/*` templates, `pagination/*`, `theme_bootstrap/*` (uses
`{% load staticfiles %}`, gone in Django 4.0) and `_account_bar.html` are
unreachable and go with the rest; `races/templates/registration/*` are unrouted
Django auth views.

**Integration testing** (checklist 6.1/6.3): end-to-end workflows, cross-browser
and mobile, performance and load testing with realistic data volumes, security
audit, accessibility (WCAG 2.1 AA).

**Success Criteria:** application fully functional in production; no critical
errors; performance targets met; users can access and use the application.

---

## Phase 7: Optimization (Ongoing)

Leverage modern Django features and optimize once the new stack is live:

- Django 5.x features audit (`db_default`, composite PKs where beneficial,
  async views if beneficial), `select_related`/`prefetch_related` and index
  review
- Redis caching for frequently accessed data; API response caching; rate
  limiting/throttling; CSP and security headers; dependency security scans
- Monitoring: Sentry error tracking, application metrics, uptime monitoring,
  performance dashboards, privacy-respecting analytics
- Frontend: code splitting, lazy routes, image optimization, bundle analysis,
  Astro build optimization
- Accessibility remediation

Tasks tracked in [checklist §7](MODERNIZATION_CHECKLIST.md).

---

## Migration Strategies & Risk Mitigation

### Risk: Breaking Existing Functionality

**Mitigation:**
- Work on feature branches merged to `modernization` by reviewed PR; production
  remains stable
- Comprehensive test suite before deployment
- Full integration testing before production deployment
- Rollback plan ready (previous Docker image + database backup)
- Database backup immediately before deployment

### Risk: Data Loss During Migration

**Mitigation:**
- Database backups before any migration
- Test migrations on copy of production data
- Verify data integrity after migrations (the A2 and 0022 migrations were both
  verified forward and reverse against a database copy)
- Keep audit trail of changes

### Risk: User Adoption of New Frontend

**Mitigation:**
- Similar UI/UX to existing application (minimize learning curve)
- User training materials and video walkthrough
- Advance communication about changes
- Feedback collection mechanism; support channel; responsiveness to early
  feedback

### Risk: Performance Degradation

**Mitigation:**
- Load testing before launch
- Monitoring and alerting
- Performance budgets
- Database query optimization (C11 batched paths already landed)

---

## Resource Requirements

### Development Team
- 1 Full-stack developer or 1 Backend + 1 Frontend developer
- Part-time DevOps for deployment
- QA/Testing support (can be same developers)

### Timeline
- **Phase 1 (Foundation):** 4 weeks — done
- **Phase 2 (Backend API):** 8 weeks — 2.0/2.1 done, 2.2–2.4 in progress
- **Phase 3 (Monorepo setup):** 2 weeks
- **Phase 4 (Management frontend):** 14 weeks
- **Phase 5 (Astro site):** 6 weeks (overlaps Phase 4)
- **Phase 6 (Integration & deployment):** 5 weeks
- **Phase 7 (Optimization):** ongoing
- **Buffer:** 3 weeks

*Note: Timeline assumes part-time development (15-20 hours/week). Full-time
development could complete in 5-6 months.*

**Development Approach:** All work is done on short-lived branches merged into
the `modernization` integration branch by reviewed pull request. Production
remains on `master` branch and stays stable throughout development. Once all
phases are complete and tested, the new version is merged and deployed to
production in a single cutover.

### Infrastructure Costs

**Development:** Free tier services sufficient.

**Production:**
- Backend: Current Digital Ocean droplet (unchanged)
- Astro hosting: $0-20/month (per-club instances)

---

## Success Metrics

### Technical Metrics
- [ ] Test coverage > 80%
- [ ] API response time < 200ms (p95)
- [ ] Frontend bundle size < 500KB
- [ ] Lighthouse score > 90
- [ ] Zero critical security vulnerabilities
- [ ] 99.9% uptime

### User Experience Metrics
- [ ] Page load time < 2 seconds
- [ ] Time to interactive < 3 seconds
- [ ] User error rate < 5%
- [ ] User satisfaction score > 4/5

### Business Metrics
- [ ] No data loss during migration
- [ ] < 1 day downtime total
- [ ] Feature parity with old application
- [ ] Successful user adoption (> 80%)

---

## Appendix

### A. Styling Decision

**Decided (2026-10-11): Material UI.** The vendored race-day app is already
built on MUI 5 + Emotion, and `apps/manage` matches it so shared components and
the generated client are used identically by both. The Tailwind/Chakra/CSS
Modules options were considered and are not taken; the Astro site may use
Tailwind with shared design tokens (Phase 5).

### B. Authentication Flow (settled)

1. User logs in via `POST /api/v1/auth/token/`
2. Backend returns the access token (held in memory only) and sets the refresh
   token in an httpOnly SameSite cookie
3. Frontend includes `Authorization: Bearer <access>` on API calls
4. On expiry, frontend calls `POST /api/v1/auth/token/refresh/` (with CSRF
   header); the refresh token rotates
5. `POST /api/v1/auth/logout/` blacklists the refresh token

Social auth (Strava) is deferred for the initial rollout; reintroduce only if
product priority returns, as a separate slice.

### C. Reference ViewSet Shape

```python
# races/apps/cabici/api/views/race.py (target layout, 2.4)
from rest_framework import viewsets, filters
from django_filters.rest_framework import DjangoFilterBackend


class RaceViewSet(viewsets.ModelViewSet):
    queryset = Race.objects.select_related("club", "location").all()
    serializer_class = RaceSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["club", "status", "discipline"]
    search_fields = ["title", "location__name"]
    ordering_fields = ["date", "title"]
```

### D. Useful Resources

**Django:** [Django 5.2 release notes](https://docs.djangoproject.com/en/5.2/releases/5.2/),
[DRF](https://www.django-rest-framework.org/),
[drf-spectacular](https://drf-spectacular.readthedocs.io/),
[Simple JWT](https://django-rest-framework-simplejwt.readthedocs.io/)

**React/Astro:** [React](https://react.dev/), [Vite](https://vitejs.dev/guide/),
[TanStack Query](https://tanstack.com/query/latest),
[React Router](https://reactrouter.com/), [Astro](https://docs.astro.build/)

**Testing/Deployment:** [Playwright](https://playwright.dev/),
[Testing Library](https://testing-library.com/)

---

## Next Steps

The live task list is [MODERNIZATION_CHECKLIST.md](MODERNIZATION_CHECKLIST.md).
As of 2026-12-15 the open backend work is: 2.2 public/member endpoint design,
2.3 remaining auth defects and allauth SPA links, 2.4 remaining resource
ViewSets (club scoping, pagination, the serializer split and the
`api/{filters,serializers,views}` package split landed; the explicit URL map
is the routing decision — no `DefaultRouter`), then 2.6–2.8 (2.5 content API and flatpage removal
landed);
the pre-deploy `checkconstraints` run against a production copy is the one
operational item carried from 2.1.

---

*Last Updated: 2026-12-15*
*Version: 2.0 (restructured to the replanned phase sequence; single checklist)*
