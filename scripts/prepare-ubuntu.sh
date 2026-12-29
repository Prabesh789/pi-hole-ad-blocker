#!/usr/bin/env bash
set -euo pipefail

# Run this script on your Raspberry Pi 4 (Ubuntu) BEFORE running `docker compose up -d`.
# What it does:
#   1. Disables Ubuntu's systemd-resolved DNSStubListener to free port 53
#   2. Ensures /etc/resolv.conf points to /run/systemd/resolve/resolv.conf
#   3. Installs Docker Engine + Docker Compose plugin if not already installed
#   4. Opens UFW firewall ports (53, 80, 8080, 8443) if UFW is active

if [[ "${EUID}" -ne 0 ]]; then
  echo "Please run with sudo: sudo $0"
  exit 1
fi

echo "=== 1. Disabling systemd-resolved DNSStubListener (frees port 53) ==="
mkdir -p /etc/systemd/resolved.conf.d
cat <<'EOF' > /etc/systemd/resolved.conf.d/no-stub.conf
[Resolve]
DNSStubListener=no
EOF

echo "=== 2. Updating /etc/resolv.conf symlink ==="
if [[ -e /run/systemd/resolve/resolv.conf ]]; then
  rm -f /etc/resolv.conf
  ln -s /run/systemd/resolve/resolv.conf /etc/resolv.conf
fi

systemctl restart systemd-resolved

if [[ ! -L /etc/resolv.conf && -e /run/systemd/resolve/resolv.conf ]]; then
  rm -f /etc/resolv.conf
  ln -s /run/systemd/resolve/resolv.conf /etc/resolv.conf
fi

echo "=== 3. Checking if port 53 is free ==="
if ss -lntup 'sport = :53' | grep -q ':53'; then
  echo "[WARN] Something is still listening on port 53:"
  ss -lntup 'sport = :53'
else
  echo "[OK] Port 53 is free and ready for Pi-hole."
fi

echo "=== 4. Checking Docker & Docker Compose ==="
if ! command -v docker >/dev/null 2>&1; then
  echo "Docker not found — installing Docker Engine via official convenience script..."
  curl -fsSL https://get.docker.com | sh
  TARGET_USER="${SUDO_USER:-$USER}"
  if [[ -n "${TARGET_USER}" && "${TARGET_USER}" != "root" ]]; then
    usermod -aG docker "${TARGET_USER}"
    echo "Added '${TARGET_USER}' to the docker group (log out and back in to run docker without sudo)."
  fi
else
  echo "[OK] Docker is already installed: $(docker --version)"
fi

echo "=== 5. Checking UFW firewall ==="
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  echo "UFW is active — allowing DNS (53), Dashboard (80), and Pi-hole Admin (8080, 8443)..."
  ufw allow 53/tcp
  ufw allow 53/udp
  ufw allow 80/tcp
  ufw allow 8080/tcp
  ufw allow 8443/tcp
else
  echo "UFW is inactive or not installed — skipping firewall rules."
fi

echo
echo "=== Ubuntu Pi 4 Prep Complete! ==="
echo "Next steps:"
echo "  1. cp .env.example .env && nano .env   # set PIHOLE_PASSWORD & TZ"
echo "  2. docker compose up -d --build"
