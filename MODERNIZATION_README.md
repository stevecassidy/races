# 🚀 Cabici Modernization Project

Welcome to the Cabici application modernization project! This directory contains all documentation for transforming the application from Django 4.2 + jQuery/Bootstrap 3 to Django 5.2 + React TypeScript.

## 📁 Documentation Overview

| Document | Purpose | Read When |
|----------|---------|-----------|
| **[QUICK_START.md](QUICK_START.md)** | Getting started guide | Starting the project |
| **[MODERNIZATION_SUMMARY.md](MODERNIZATION_SUMMARY.md)** | High-level overview | Understanding the approach |
| **[MODERNIZATION_CHECKLIST_v2.md](MODERNIZATION_CHECKLIST_v2.md)** | Task tracking (authoritative) | Daily development |
| **[MODERNIZATION_CHECKLIST.md](MODERNIZATION_CHECKLIST.md)** | Old tracker, superseded by v2 | Reference only |
| **[MODERNIZATION_PLAN.md](MODERNIZATION_PLAN.md)** | Detailed implementation guide (frontend design in §3+ superseded) | Implementing each phase |
| **[REPLANNED_ARCHITECTURE.md](REPLANNED_ARCHITECTURE.md)** | Operative management + Astro presentation split | Before planning frontend work |
| **[MODEL_REVIEW.md](MODEL_REVIEW.md)** | Model & API review (Phase 2 input) | Before touching models or the API |
| **[TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md)** | Current state analysis | Understanding the codebase |

## 🎯 Project Goals

Transform the Cabici cycling application into a modern, maintainable system:

- ✅ Update Django 4.2 → 5.2
- ✅ Replace jQuery/Bootstrap 3 → React + TypeScript
- ✅ Complete REST API implementation
- ✅ Modern authentication (JWT)
- ✅ Comprehensive testing
- ✅ Improved performance and security

## 🏗️ Architecture Transformation

### Before (Current)
```
┌─────────────────────────────────────┐
│         Django 4.2                  │
│                                     │
│  ┌──────────────┐  ┌─────────────┐ │
│  │  Templates   │  │ Partial API │ │
│  │  (jQuery)    │  │    (DRF)    │ │
│  └──────────────┘  └─────────────┘ │
│                                     │
│  Bootstrap 3 + jQuery 3.3.1        │
└─────────────────────────────────────┘
```

### After (Target — replanned)
```
          one repo, three apps, one generated client
┌──────────────────────────────┐   ┌───────────────────────┐
│ frontend/apps/manage         │   │ Django 5.2            │
│  (React management SPA)      │──►│  /api/v1/  (DRF)      │
├──────────────────────────────┤   │                       │
│ frontend/apps/raceday        │   │  OpenAPI schema ──────┼──► frontend/
│  (vendored, offline PWA)     │──►│                       │    packages/api-client
├──────────────────────────────┤   │  JWT auth             │    (generated types)
│ frontend/apps/web            │   │                       │
│  (Astro public site,         │──►│  CORS: keep-listed    │
│   per-club, cross-origin)    │   │  Astro origins only   │
└──────────────────────────────┘   └───────────────────────┘
```

The management stack is fixed by the app already in production: **React 18 +
TypeScript + Vite + MUI + react-hook-form + axios + Vitest**. The replanned
architecture ([REPLANNED_ARCHITECTURE.md](REPLANNED_ARCHITECTURE.md)) adds a third
build target — an **Astro** public/presentation site deployed once per club,
cross-origin — while `apps/manage` and `apps/raceday` are served same-origin by
Django via WhiteNoise. CORS therefore survives, but only as a keep-list for the
Astro origins (this superseds the earlier “CORS deleted outright” decision).

## ⏱️ Timeline

**Total Duration:** ~38 weeks part-time (re-sequenced by the replan; see
REPLANNED_ARCHITECTURE.md and MODERNIZATION_CHECKLIST_v2.md)

- **Phase 1:** Foundation (4 weeks) ✅ complete
- **Phase 2:** Backend API rebuild — **in progress**
- **Phase 3:** Frontend monorepo setup
- **Phase 4:** Management frontend (React: `apps/manage` + vendored `apps/raceday`)
- **Phase 5:** Presentation frontend (Astro: `apps/web`)
- **Phase 6:** Integration & Deployment
- **Phase 7:** Optimization (ongoing)

### Key Decision: the existing API is rebuilt, not adapted

Phase 2 does **not** extend `races/apps/cabici/api.py`. That API grew ad-hoc
around specific jQuery screens (per-view query params, inconsistent rider
identifiers, `fields='__all__'` writes, no schema or versioning) and its in-repo
clients are deleted in Phase 4. It is replaced by a contract-first `/api/v1/`
generated from an OpenAPI spec, with the model layer hardened first. Rationale
and evidence: [MODEL_REVIEW.md](MODEL_REVIEW.md).

**The race-day client is in-house, and the React version moves in.** The race-day
entry app is the only way to add riders today. The system doing that is the
**Angular 8 app** — deployed, old, reliable. It was rewritten in React 18 in its
own repo (`stevecassidy/cabici-raceday-react`), which is **unfinished and predates
the server-side modernization**; that React app is what gets **vendored into this
repository** (see “Key Decision: one repo, two apps”). So the contract is
co-designed rather than frozen externally — but **Angular remains the
compatibility target**, its wire format is the reference, and **DRF token auth
survives until Angular is deliberately retired after cutover**. The XLS rider
export retires unused: the React app fetches riders as JSON.

Reading both clients is what made this a Phase 2 task rather than a Phase 3 one:

- **D1/D2 are React-only, so not live and not urgent** — the app sends
  `newriders` where the server reads `riders` (rider creations vanish), and maps
  downloads by `entry.rider` where the API returns a display string (loading a
  race always yields an empty sheet). Angular gets both right.
- **A9 was the one live production bug (fixed):** the server compared
  `grade_change` to `"y"` while **both** clients send a boolean, so in-race grade
  changes had never applied in production.
- **D3's server half is real regardless of client (fixed):** there was no
  permission class and no transaction — any authenticated user could replace a
  race's results.
- **A8 is deferred (owner decision, 2026-10-21):** the React app ships a complete
  manual membership-verification flow sending `verifiedMemberDate`, and the server
  ignores it. With AusCycling polling withdrawn, production has no verification at
  all — but there is no authoritative membership source to build against yet, so
  the membership track waits for the provider spec.

### Key Decision: one repo, three apps (monorepo)

All three frontends live under a `frontend/` workspace root — `apps/manage` (React
management SPA), `apps/raceday` (the vendored race-day PWA), `apps/web` (Astro public
site) and `packages/api-client` (generated from the server's OpenAPI schema). This
supersedes the earlier “separate frontend repository” recommendation, and the reason
is D1/D2 themselves: two repos hand-maintaining one wire format, with every layer
mocking the layer beneath it, is exactly how a silent data-loss bug survived. A
generated shared client makes that class of bug uncompilable.

**Deployment is a hybrid:** Django serves the two management builds via WhiteNoise
on one origin (`/` for `apps/manage`, `/raceday/` for the PWA), so the refresh token
can be an httpOnly cookie and there is one image and one cutover for them. The
replanned Astro site is deployed separately, once per club, and talks to the API
cross-origin — so CORS is not deleted but kept as a tight origin keep-list. See
REPLANNED_ARCHITECTURE.md §1 and §5.

### Key Decision: Angular is live, and it is the compatibility target

The deployed race-day system is the **Angular 8 app** — old, reliable, and
working. The React rewrite is **unfinished and predates the server-side
modernization**. So Angular keeps running untouched through Phases 2 and 3, the new
results endpoint must accept what Angular sends unchanged, and **DRF token auth
survives until Angular is deliberately retired in a separate step after
cutover**. Angular is also the only correct record of the upload/download wire
format — the React app got two details wrong (D1/D2), and because it is not
deployed those are fix-on-vendoring work rather than production incidents. Its
semantics are extracted into this repo's `docs/` so the specification does not
depend on a sibling checkout surviving.

### Key Decision: retire before rebuilding

The owner briefing established that the **ingest pipelines are out of date** and
that **AusCycling membership polling has been withdrawn**, pending a new API
provider. Phase 2 therefore opens with a retirement pass — **3,463 Python lines and
11 dependencies** — which resolves four of the nine model defects by removal
rather than repair. **WMCC is the only client club**, so the API must not be
designed for multi-tenancy, and the hardcoded pointscale becomes data instead of
a bug. Membership categories are to be redesigned around the new AusCycling
system once its spec lands. The category vocabulary was updated to the new
`Ride`/`Club`/`Race` set (A2); the rest of the membership work is deferred until
that spec lands (owner decision, 2026-10-21).

## 🔑 Key Principles

### Development Branch Strategy
- One branch per change, merged to `modernization` by reviewed pull request
- `modernization` never receives direct commits — it is the integration branch
- Production stays stable on `master` (hotfix branches + PR only)
- Single deployment when complete
- No backward compatibility concerns during development

### Quality First
- Comprehensive testing before deployment
- Code quality tools (Black, ruff, mypy)
- CI/CD pipeline
- Security audits

### Modern Best Practices
- TypeScript for type safety
- React Query for state management
- API-first architecture
- Comprehensive documentation

## 🚦 Getting Started

### Quick Start (15 minutes)

```bash
# 1. Switch to the development branch (already created)
git checkout modernization

# 2. Set up environment
python -m venv .venv
source .venv/bin/activate  # or .venv\Scripts\activate on Windows
pip install -r requirements/dev.txt
pre-commit install

# 3. Run the quality gates and tests
ruff check . && black --check . && python bin/runtests.py

# 4. Start Phase 2 work!
# See MODERNIZATION_CHECKLIST.md for the current task list
```

### What to Read First

1. **[QUICK_START.md](QUICK_START.md)** - Start here for setup instructions
2. **[MODERNIZATION_SUMMARY.md](MODERNIZATION_SUMMARY.md)** - Understand the overall approach
3. **[REPLANNED_ARCHITECTURE.md](REPLANNED_ARCHITECTURE.md)** - The operative architecture
4. **[MODERNIZATION_CHECKLIST_v2.md](MODERNIZATION_CHECKLIST_v2.md)** - Your daily task list
5. **[MODERNIZATION_PLAN.md](MODERNIZATION_PLAN.md)** - Detailed phase-by-phase guidance (backend)

## 📊 Progress Tracking

### Current Status

```
Phase 1: Foundation              [██████████] 100% ✅
Phase 2: Backend API Rebuild     [█████░░░░░] ~50% ← in progress
Phase 3: Frontend Monorepo Setup [░░░░░░░░░░] 0%
Phase 4: Management Frontend     [░░░░░░░░░░] 0%
Phase 5: Presentation (Astro)    [░░░░░░░░░░] 0%
Phase 6: Integration & Deploy    [░░░░░░░░░░] 0%
Phase 7: Optimization            [░░░░░░░░░░] 0%
───────────────────────────────────────────────
Overall Progress:                [██░░░░░░░░] ~20%
```

Verified state of the `modernization` branch (2026-12-13): Django 5.2 / Python
3.14, clean-install boot, 126 tests passing, lint/format/type
checks gated in CI, plus the v1 contract-first API (read layer + auth + schema)
landed on top of Phase 1. See the per-phase notes in
[`MODERNIZATION_CHECKLIST_v2.md`](MODERNIZATION_CHECKLIST_v2.md) and the original
Phase 1 exit notes in [`MODERNIZATION_CHECKLIST.md`](MODERNIZATION_CHECKLIST.md).

### Milestones

- [x] Week 4: Django 5.2 upgraded
- [ ] Week 12: Complete REST API
- [ ] Week 26: React frontend complete
- [ ] Week 32: 🎉 Production deployment
- [ ] Week 38: Optimization complete

## 🛠️ Technology Stack

### Backend
- Django 5.2
- Django REST Framework
- PostgreSQL
- Redis (caching)
- Gunicorn + WhiteNoise
- Docker

### Frontend
- React 18 + TypeScript + Vite (management apps)
- React Router 6
- TanStack Query (React Query)
- **Material UI** for `apps/manage` + `apps/raceday` (fixed by the vendored
  race-day app)
- **Astro** + React islands (+ Tailwind) for the public site `apps/web`
- pnpm workspaces under `frontend/`
- Axios

### Development Tools
- Black (code formatting)
- Ruff (linting)
- Mypy (type checking)
- Vitest (testing)
- Playwright (E2E tests)
- GitHub Actions (CI/CD)

### Infrastructure
- Docker + Docker Compose (multi-stage: Node builds the management SPAs)
- **Same-origin management apps:** Django + WhiteNoise serve `apps/manage` and
  `apps/raceday`
- **Cross-origin Astro:** `apps/web` deployed once per club (Cloudflare Pages /
  Netlify recommended); Django CORS keep-lists the Astro origins
- Digital Ocean (backend)
- Sentry (monitoring — already a dependency of `apps/raceday`)

## 📈 Success Metrics

### Technical
- [ ] Test coverage >80%
- [ ] API response time <200ms (p95)
- [ ] Frontend loads in <2 seconds
- [ ] Lighthouse score >90
- [ ] Zero critical vulnerabilities

### Business
- [ ] Feature parity with current app
- [ ] No data loss
- [ ] <1 hour downtime
- [ ] Positive user feedback

## 🤝 Contributing

### Workflow

1. Branch off `modernization` (`feature/…`, `fix/…`, `chore/…`, `refactor/…`, `docs/…`)
2. Make small, focused commits — one logical change each
3. Write tests for new code
4. Run the quality gates: `ruff check .`, `black --check .`, `mypy races`,
   `python bin/runtests.py`
5. Push the branch and open a PR targeting `modernization`
6. Wait for CI, then for review — **the owner merges**

```bash
git checkout modernization && git pull
git checkout -b chore/phase2.1-model-constraints
# ... work ...
git push -u origin HEAD
```

### Code Quality

The gates are **mandatory before every commit/PR** — do not rely on the pre-commit
hooks (they interfere with committing via VSCode); run them explicitly:

```bash
ruff check --fix .          # Lint and autofix (includes import sorting)
black .                     # Format code (run after ruff)
mypy races                  # Type check
python bin/runtests.py      # Tests
```

### Commit Messages

Use clear, descriptive commit messages:
```
✅ Good:
- "Add JWT authentication to API"
- "Update Django to 5.2"
- "Implement race list component"

❌ Avoid:
- "Fix stuff"
- "WIP"
- "Updates"
```

**Attribution:** assistant contributions use an `Assisted by: <model> (<PI_MODEL>
via <PI_PROVIDER>)` footer naming the model that actually ran — read it from the
environment, never assumed, and not as a `Co-Authored-By` trailer. See
`.github/copilot-instructions.md` → Commit & PR attribution.

## 📖 Additional Resources

### Django
- [Django 5.2 Documentation](https://docs.djangoproject.com/en/5.2/)
- [Django REST Framework](https://www.django-rest-framework.org/)

### React
- [React Documentation](https://react.dev/)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/)
- [Vite Guide](https://vitejs.dev/guide/)

### Tools & Libraries
- [TanStack Query](https://tanstack.com/query/latest)
- [React Router](https://reactrouter.com/)
- [Tailwind CSS](https://tailwindcss.com/)

## 🆘 Getting Help

### Documentation
1. Check the relevant .md file for your phase
2. Search existing issues
3. Review similar code in the codebase

### Questions
- Create a GitHub issue for technical questions
- Use clear, specific titles
- Include context and what you've tried

## 🎯 Next Steps

Phase 1 (Foundation) is complete and Phase 2 (Backend API) is in progress. From here:

1. ✅ **Read this README** - You're here!
2. ⬜ **Read [REPLANNED_ARCHITECTURE.md](REPLANNED_ARCHITECTURE.md)** — the operative
   management + Astro presentation split
3. ⬜ **Track progress daily** with [MODERNIZATION_CHECKLIST_v2.md](MODERNIZATION_CHECKLIST_v2.md)
4. ⬜ **Read [MODEL_REVIEW.md](MODEL_REVIEW.md)** — why the API is being rebuilt,
   what the models need, and the D1–D4 race-day upload defects
5. ⬜ **Continue Phase 2** — finish 2.4 (uniform write permissions, pagination,
   club scoping), then 2.5 content API, 2.6 race-day contract, then retire
   `legacy_api.py` (2.8)

```bash
# set up a development environment
git checkout modernization
python -m venv .venv && source .venv/bin/activate
pip install -r requirements/dev.txt
pre-commit install
python bin/runtests.py
```

## 📝 Project Status

**Status:** Phase 2 (Backend API) in progress  
**Created:** 2026-08-29  
**Last Updated:** 2026-12-13  
**Target Completion:** Q2 2027  
**Current Phase:** Phase 2 - Backend API Rebuild (retirement, most model hardening,
the v1 read layer and auth are on `modernization`; 2.4–2.8 remain)

---

## 💪 Let's Build Something Great!

This modernization will transform the Cabici application into a maintainable, performant, and user-friendly system. The foundation is solid, the plan is clear, and the path forward is well-defined.

---

*Last Updated: 2026-10-11*
