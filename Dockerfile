# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Builder stage: install ALL Python dependencies here, as root, with the build
# toolchain available. The runtime stage only copies the finished venv and
# never runs pip (a venv copied between stages is fragile when pip later runs
# as the non-root user).
# ---------------------------------------------------------------------------
FROM python:3.14-alpine AS builder

RUN apk add --no-cache build-base libffi-dev openssl-dev postgresql-dev python3-dev musl-dev

RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH
WORKDIR /build

# Runtime dependencies only; development tooling (requirements/dev.txt) is
# installed in the local virtualenv, not in the image.
COPY requirements/ requirements/
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements/production.txt

# ---------------------------------------------------------------------------
# Runtime stage: the deployed image.
# ---------------------------------------------------------------------------
FROM python:3.14-alpine AS runtime

ARG APP_HOME=/usr/src/app
ARG USERNAME=vscode

# curl serves the compose healthcheck, bash is the login shell. The
# user/group and app dir are created up front so the COPY --chown below can
# reference them.
RUN apk add --no-cache curl bash \
    && addgroup -S app \
    && adduser -D -u 1000 -G app -s /bin/bash "$USERNAME" \
    && mkdir -p "$APP_HOME" \
    && chown -R "$USERNAME:app" "$APP_HOME"

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# The finished venv from the builder (all pip installs happen there).
COPY --from=builder --chown=$USERNAME:app /opt/venv /opt/venv

# Run as a non-root user (uid 1000).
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
