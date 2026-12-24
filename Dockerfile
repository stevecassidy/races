# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Builder stage: install ALL Python dependencies here, as root, with the build
# toolchain available. The runtime stage only copies the finished venv and
# never runs pip (a venv copied between stages is fragile when pip later runs
# as the non-root user).
# ---------------------------------------------------------------------------
FROM python:3.14-alpine AS builder

ARG INSTALL_DEV=false

RUN apk add --no-cache build-base libffi-dev openssl-dev postgresql-dev python3-dev musl-dev

RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH
WORKDIR /build

# Runtime dependencies always; development tooling (debug toolbar, black,
# ruff, mypy, coverage, pre-commit) only when building the dev container.
COPY requirements/ requirements/
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements/production.txt \
    && if [ "$INSTALL_DEV" = "true" ]; then \
           pip install --no-cache-dir -r requirements/dev.txt; \
       fi

# ---------------------------------------------------------------------------
# Runtime stage: the deployed image, and the base image for the dev container
# (.devcontainer/build-image.sh builds it with INSTALL_DEV=true and
# APP_HOME=/workspaces/races-git).
# ---------------------------------------------------------------------------
FROM python:3.14-alpine AS runtime

ARG APP_HOME=/usr/src/app
ARG USERNAME=vscode
ARG INSTALL_DEV=false

# curl serves the compose healthcheck, bash is the login shell. Dev-only
# extras (git for pre-commit, psql for the compose database) are installed
# only when building the dev container. The user/group and app dir are
# created up front so the COPY --chown below can reference them.
RUN apk add --no-cache curl bash \
    && if [ "$INSTALL_DEV" = "true" ]; then \
           apk add --no-cache git openssh-client postgresql17-client; \
       fi \
    && addgroup -S app \
    && adduser -D -u 1000 -G app -s /bin/bash "$USERNAME" \
    && mkdir -p "$APP_HOME" \
    && chown -R "$USERNAME:app" "$APP_HOME"

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# The finished venv from the builder (all pip installs happen there).
COPY --from=builder --chown=$USERNAME:app /opt/venv /opt/venv

# Run as a non-root user (uid 1000) so dev-container bind mounts do not create
# root-owned files on the host.
USER $USERNAME
WORKDIR $APP_HOME

# Copy the project last so the dependency layers above stay cached across
# code changes.
COPY --chown=$USERNAME:app . .

# gunicorn.config.py binds 0.0.0.0 on gunicorn's default port.
EXPOSE 8000

# Default for `docker run`; docker-compose overrides this to run collectstatic
# and migrations before starting gunicorn.
CMD ["gunicorn", "-c", "gunicorn.config.py", "races.wsgi"]
