# Cabici

Cabici is a Django-based web application for managing cycling races, clubs, riders, and results.

## 🚧 Modernization Project

**Important:** This project is undergoing a comprehensive modernization to Django 5.2 + React.

📖 **See [MODERNIZATION_README.md](MODERNIZATION_README.md) for complete details.**

### Quick Links
- [Modernization Summary](MODERNIZATION_SUMMARY.md) - Overview and approach
- [Implementation Plan](MODERNIZATION_PLAN.md) - Detailed phase-by-phase guide
- [Task Checklist](MODERNIZATION_CHECKLIST.md) - Progress tracking
- [API Developer Guide](docs/api-developer-guide.md) - Practical JWT authentication flow for v1
- [Technical Assessment](TECHNICAL_ASSESSMENT.md) - Current state analysis
- [Quick Start Guide](QUICK_START.md) - Getting started

### Development Branch Strategy
All modernization work is being done on the `modernization` branch. The `master` branch remains stable for production until the new version is complete and tested.

---

## Deployment

## Digital Ocean

Use docker to package the Django application.  

To build:

```shell
docker build -f Dockerfile -t docker.pkg.github.com/stevecassidy/races/web:latest . 
docker login docker.pkg.github.com -u stevecassidy -p <token>
docker push docker.pkg.github.com/stevecassidy/races/web:latest
```

On the host:

```shell
docker login docker.pkg.github.com -u stevecassidy -p <token>
docker pull docker.pkg.github.com/stevecassidy/races/web:latest
docker run -d --env-file env.prod -p 8000:8000  docker.pkg.github.com/stevecassidy/races/web:latest gunicorn --bind=0.0.0.0  races.wsgi
```

`.env.prod` contains the production configuration environment

Nginx installed on the Droplet routes traffic to the docker container.

Postgresql installed on the droplet serves the database.

Create database user with a password (under the postgres account):

```shell
createuser -P -s -e cabici
```

Create database (again as postgres):

```shell
createdb cabici
```

Restore database from backup (as root)

```shell
zcat cabici_pg-20201128.sql.gz | psql -U cabici -W --host=localhost
```

## Running Tests

```shell
docker-compose run web python bin/production.py test
```

## Development under Docker Compose

Run under docker componse to get a postgres database.  

```shell
docker compose run -d
```

Should start web server on port 8000.

Restore database from backup into compose container:

```shell
docker compose exec -T db psql -U cabici -W --host=localhost < cabici_2023-01-01.Sunday.sql
```

## Dev Containers (VS Code)

A dev container with PostgreSQL is configured in `.devcontainer/` — the web
service is built from the root `Dockerfile` with the dev requirements
(`INSTALL_DEV=true`) and the repo mounted at `/workspaces/races-git`.

1. Build the dev-container image (re-run whenever the `Dockerfile` or
   `requirements/*.txt` change):

   ```shell
   ./.devcontainer/build-image.sh
   ```

   The compose file uses this pre-built image because the Dev Containers CLI
   cannot build a compose `build:` section on Docker Desktop 4.97+ (it wraps
   the Dockerfile in a temp file outside the build context, which BuildKit
   rejects without an `fs.read` entitlement).
2. Make sure `.env.dev` exists (`cp .env.dev.dist .env.dev`) — it is optional
   for the dev container but provides API keys.
3. In VS Code: **Dev Containers: Reopen in Container**.
3. The `db` service starts healthy and migrations are applied automatically
   (`postCreateCommand`).
4. Start the dev server in a container terminal (uses Postgres via
   `races.settings.docker`):

   ```shell
   python bin/docker.py runserver 0.0.0.0:8000
   ```

   Port 8000 is forwarded automatically. Run tests with `python bin/runtests.py`
   and lint/format via `pre-commit run --all-files` (hooks are installed on
   container create).
