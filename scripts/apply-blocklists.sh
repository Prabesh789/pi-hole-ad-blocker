#!/usr/bin/env bash
set -euo pipefail

# Phase 6 helper: Subscribe curated low-breakage blocklists via Pi-hole v6 API
# and refresh Gravity inside the running `pihole` Docker container.
#
# Usage:
#   ./scripts/apply-blocklists.sh               # Default balanced profile (HaGeZi Light + OISD Small)
#   ./scripts/apply-blocklists.sh --strict      # Adds HaGeZi Multi Normal + EasyPrivacy

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${ROOT_DIR}/.env"
PROFILE="balanced"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --strict)
      PROFILE="strict"
      shift
      ;;
    --balanced)
      PROFILE="balanced"
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [--balanced | --strict]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "[ERROR] ${ENV_FILE} not found. Copy .env.example to .env and set PIHOLE_PASSWORD first." >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a
source "${ENV_FILE}"
set +a

PIHOLE_WEB_PORT="${PIHOLE_WEB_PORT:-8080}"
PIHOLE_API_URL="${PIHOLE_API_URL:-http://127.0.0.1:${PIHOLE_WEB_PORT}/api}"

if [[ -z "${PIHOLE_PASSWORD:-}" ]]; then
  echo "[ERROR] PIHOLE_PASSWORD is empty in .env" >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "[ERROR] python3 is required to call the Pi-hole v6 REST API cleanly." >&2
  exit 1
fi

echo "=== Applying curated Pi-hole v6 blocklists (profile: ${PROFILE}) ==="

PIHOLE_API_URL="${PIHOLE_API_URL}" \
PIHOLE_PASSWORD="${PIHOLE_PASSWORD}" \
BLOCKLIST_PROFILE="${PROFILE}" \
python3 - <<'PY'
import json
import os
import sys
import urllib.error
import urllib.request

api_url = os.environ["PIHOLE_API_URL"].rstrip("/")
password = os.environ["PIHOLE_PASSWORD"]
profile = os.environ["BLOCKLIST_PROFILE"]

lists = [
    (
        "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/light.txt",
        "HaGeZi Multi Light (Ads & Trackers)",
    ),
    (
        "https://small.oisd.nl",
        "OISD Small (Low False-Positive)",
    ),
]

if profile == "strict":
    lists.extend([
        (
            "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/pro.txt",
            "HaGeZi Multi Pro (Strict Ads & Trackers)",
        ),
        (
            "https://v.firebog.net/hosts/Easyprivacy.txt",
            "Firebog EasyPrivacy (Telemetry)",
        ),
    ])

def request(method, path, payload=None, sid=None):
    headers = {"Accept": "application/json"}
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")
    if sid:
        headers["X-FTL-SID"] = sid
        headers["sid"] = sid
    req = urllib.request.Request(f"{api_url}{path}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=15) as resp:
        body = resp.read().decode("utf-8")
        return resp.status, json.loads(body) if body else {}

try:
    _, auth_data = request("POST", "/auth", {"password": password})
    sid = auth_data.get("session", {}).get("sid")
    if not sid:
        print("[ERROR] Authentication succeeded without session ID.", file=sys.stderr)
        sys.exit(1)
except Exception as exc:
    print(f"[ERROR] Could not authenticate to {api_url}/auth: {exc}", file=sys.stderr)
    sys.exit(1)

try:
    _, existing_data = request("GET", "/lists", sid=sid)
    existing_urls = {item.get("address", "").strip() for item in existing_data.get("lists", [])}

    for url, comment in lists:
        if url in existing_urls:
            print(f"[SKIP] Already subscribed: {comment}")
            continue
        request(
            "POST",
            "/lists",
            {"address": url, "type": "block", "comment": comment, "enabled": True, "groups": [0]},
            sid=sid,
        )
        print(f"[ADD]  Subscribed: {comment}")
finally:
    try:
        request("DELETE", "/auth", sid=sid)
    except Exception:
        pass
PY

echo "=== Updating Pi-hole Gravity database ==="
docker exec pihole pihole updateGravity
echo "[OK] Curated blocklists applied and Gravity refreshed."
