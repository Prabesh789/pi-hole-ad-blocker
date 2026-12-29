#!/usr/bin/env bash
set -euo pipefail

# Safe maintenance update script for the Raspberry Pi 4 Docker stack:
#   1. Takes a pre-update backup (if ./etc-pihole exists)
#   2. Pulls latest Pi-hole / Unbound images
#   3. Rebuilds & restarts the Companion Dashboard and stack
#   4. Displays container status & health

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
EXTRA_ARGS=("$@")

cd "${ROOT_DIR}"

if [[ -d "${ROOT_DIR}/etc-pihole" ]]; then
  echo "=== 1. Creating pre-update backup ==="
  "${SCRIPT_DIR}/backup.sh"
else
  echo "=== 1. Skipping backup (./etc-pihole not created yet) ==="
fi

echo "=== 2. Pulling latest container images ==="
docker compose "${EXTRA_ARGS[@]}" pull

echo "=== 3. Rebuilding and restarting stack ==="
docker compose "${EXTRA_ARGS[@]}" up -d --build

echo "=== 4. Container status ==="
docker compose "${EXTRA_ARGS[@]}" ps
