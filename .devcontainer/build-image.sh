#!/bin/sh
# Build the dev-container image used by .devcontainer/docker-compose.yml
# (web service: image: cabici-devcontainer:local).
#
# Run this once before "Reopen in Container", and re-run it whenever the
# Dockerfile or requirements/*.txt change.
#
# A plain `docker build` is used on purpose: the Dev Containers CLI cannot
# build a compose `build:` section on Docker Desktop 4.97+ (it wraps the
# Dockerfile in a temp file outside the build context, which BuildKit rejects
# without an fs.read entitlement). Building directly keeps the Dockerfile
# inside the context.
set -e
cd "$(dirname "$0")/.."
docker build -f Dockerfile -t cabici-devcontainer:local \
    --build-arg INSTALL_DEV=true \
    --build-arg APP_HOME=/workspaces/races-git \
    .
