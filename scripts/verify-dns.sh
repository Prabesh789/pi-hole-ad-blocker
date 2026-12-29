#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <PIHOLE_IP> [DASHBOARD_PORT=80] [PIHOLE_WEB_PORT=8080]"
  echo "Example: $0 192.168.1.50"
  exit 1
fi

PIHOLE_IP="$1"
DASHBOARD_PORT="${2:-80}"
PIHOLE_WEB_PORT="${3:-8080}"

CLEAN_DOMAINS=("example.com" "github.com")
AD_DOMAINS=("doubleclick.net" "googleadservices.com" "adservice.google.com")

echo "=== Verifying Pi-hole Stack at ${PIHOLE_IP} ==="
echo

echo "--- 1. Checking normal domain resolution (Port 53) ---"
for domain in "${CLEAN_DOMAINS[@]}"; do
  result=$(dig +short +time=3 +tries=1 "@${PIHOLE_IP}" "${domain}" | head -n 1 || true)
  if [[ -n "${result}" && "${result}" != "0.0.0.0" ]]; then
    echo "[PASS] ${domain} -> ${result}"
  else
    echo "[FAIL] ${domain} did not resolve normally (got: '${result:-empty}')"
  fi
done

echo
echo "--- 2. Checking ad/tracker blocking ---"
for domain in "${AD_DOMAINS[@]}"; do
  result=$(dig +short +time=3 +tries=1 "@${PIHOLE_IP}" "${domain}" | head -n 1 || true)
  if [[ "${result}" == "0.0.0.0" ]]; then
    echo "[PASS] ${domain} -> blocked (${result})"
  else
    echo "[WARN] ${domain} -> '${result:-empty}' (expected 0.0.0.0)"
  fi
done

echo
echo "--- 3. Checking Companion Dashboard UI (Port ${DASHBOARD_PORT}) ---"
dash_code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 "http://${PIHOLE_IP}:${DASHBOARD_PORT}/" || true)
if [[ "${dash_code}" == "200" || "${dash_code}" == "301" || "${dash_code}" == "302" ]]; then
  echo "[PASS] Companion Dashboard reachable at http://${PIHOLE_IP}:${DASHBOARD_PORT}/ (HTTP ${dash_code})"
else
  echo "[WARN] Companion Dashboard returned HTTP ${dash_code:-timeout}"
fi

echo
echo "--- 4. Checking Official Pi-hole v6 Admin UI (Port ${PIHOLE_WEB_PORT}) ---"
admin_code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 "http://${PIHOLE_IP}:${PIHOLE_WEB_PORT}/admin" || true)
if [[ "${admin_code}" == "200" || "${admin_code}" == "301" || "${admin_code}" == "302" || "${admin_code}" == "308" ]]; then
  echo "[PASS] Pi-hole Admin UI reachable at http://${PIHOLE_IP}:${PIHOLE_WEB_PORT}/admin (HTTP ${admin_code})"
else
  echo "[WARN] Pi-hole Admin UI returned HTTP ${admin_code:-timeout}"
fi
