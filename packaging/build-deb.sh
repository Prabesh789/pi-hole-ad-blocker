#!/usr/bin/env bash
set -euo pipefail

# Build a Debian/Ubuntu (.deb) Linux package for Raspberry Pi 4 (Ubuntu 22.04/24.04 & Debian)
# Works natively on Linux (via dpkg-deb) and on macOS (via standard ar + tar).
#
# Output:
#   ./dist/pihole-command-center_<VERSION>_all.deb
#
# Install on Raspberry Pi 4:
#   sudo apt install ./pihole-command-center_1.0.0_all.deb
#   sudo pihole-stack setup

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PKG_NAME="pihole-command-center"
PKG_VERSION="${1:-1.0.0}"
PKG_ARCH="all"
OUT_DIR="${ROOT_DIR}/dist"
OUT_DEB="${OUT_DIR}/${PKG_NAME}_${PKG_VERSION}_${PKG_ARCH}.deb"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "${WORK_DIR}"' EXIT

STAGE_DIR="${WORK_DIR}/stage"
DEBIAN_DIR="${STAGE_DIR}/DEBIAN"
APP_DIR="${STAGE_DIR}/opt/pi-hole-ad-blocker"
BIN_DIR="${STAGE_DIR}/usr/bin"

mkdir -p "${DEBIAN_DIR}" "${APP_DIR}" "${BIN_DIR}" "${OUT_DIR}"

echo "=== Staging ${PKG_NAME} v${PKG_VERSION} (${PKG_ARCH}) ==="

# Copy runtime stack files (excluding node_modules, build artifacts, secrets, and local data)
cp "${ROOT_DIR}/docker-compose.yml" "${APP_DIR}/"
cp "${ROOT_DIR}/.env.example" "${APP_DIR}/"
cp "${ROOT_DIR}/README.md" "${APP_DIR}/"
cp "${ROOT_DIR}/PLAN.md" "${APP_DIR}/"
cp -R "${ROOT_DIR}/docs" "${APP_DIR}/docs"
cp -R "${ROOT_DIR}/scripts" "${APP_DIR}/scripts"
cp -R "${ROOT_DIR}/unbound" "${APP_DIR}/unbound"

mkdir -p "${APP_DIR}/dashboard"
tar \
  --exclude='node_modules' \
  --exclude='dist' \
  --exclude='*.tsbuildinfo' \
  --exclude='.DS_Store' \
  -C "${ROOT_DIR}/dashboard" -cf - . | tar -C "${APP_DIR}/dashboard" -xf -

chmod 0755 "${APP_DIR}"/scripts/*.sh "${APP_DIR}/scripts/pihole-stack"
cp "${APP_DIR}/scripts/pihole-stack" "${BIN_DIR}/pihole-stack"
chmod 0755 "${BIN_DIR}/pihole-stack"

INSTALLED_SIZE="$(du -sk "${STAGE_DIR}/opt" "${STAGE_DIR}/usr" | awk '{s+=$1} END {print s}')"

cat <<EOF > "${DEBIAN_DIR}/control"
Package: ${PKG_NAME}
Version: ${PKG_VERSION}
Section: net
Priority: optional
Architecture: ${PKG_ARCH}
Installed-Size: ${INSTALLED_SIZE}
Depends: bash, curl, dnsutils, openssl, python3
Recommends: git, ufw
Maintainer: Pi-hole Command Center <https://github.com/Prabesh789/pi-hole-ad-blocker>
Homepage: https://github.com/Prabesh789/pi-hole-ad-blocker
Description: Whole-home Pi-hole v6 Docker ad blocker & Command Center UI for Raspberry Pi 4
 Installs the Pi-hole v6 + Companion Dashboard + optional Unbound Docker Compose
 stack to /opt/pi-hole-ad-blocker along with the 'pihole-stack' management CLI.
 Run 'sudo pihole-stack setup' after installation to free port 53, install Docker
 if missing, generate .env, and launch the stack.
EOF

cat <<'EOF' > "${DEBIAN_DIR}/postinst"
#!/usr/bin/env bash
set -e

chmod 0755 /opt/pi-hole-ad-blocker/scripts/*.sh /opt/pi-hole-ad-blocker/scripts/pihole-stack /usr/bin/pihole-stack

echo ""
echo "=================================================================="
echo "  pihole-command-center installed in /opt/pi-hole-ad-blocker"
echo "=================================================================="
echo "  Finish automated setup (port 53, Docker, .env & containers):"
echo "    sudo pihole-stack setup"
echo ""
echo "  Optional local recursive DNS (Unbound):"
echo "    sudo pihole-stack setup --unbound"
echo "=================================================================="
echo ""
EOF
chmod 0755 "${DEBIAN_DIR}/postinst"

cat <<'EOF' > "${DEBIAN_DIR}/prerm"
#!/usr/bin/env bash
set -e

if [[ "$1" == "remove" ]] && command -v docker >/dev/null 2>&1; then
  if [[ -f /opt/pi-hole-ad-blocker/docker-compose.yml ]]; then
    (cd /opt/pi-hole-ad-blocker && docker compose down || true)
  fi
fi
EOF
chmod 0755 "${DEBIAN_DIR}/prerm"

rm -f "${OUT_DEB}"

if command -v dpkg-deb >/dev/null 2>&1; then
  echo "Building .deb with dpkg-deb..."
  dpkg-deb --root-owner-group --build "${STAGE_DIR}" "${OUT_DEB}"
else
  echo "dpkg-deb not found — building standard Debian .deb archive with tar + ar..."
  export COPYFILE_DISABLE=1
  AR_WORK="${WORK_DIR}/ar"
  mkdir -p "${AR_WORK}"

  printf '2.0\n' > "${AR_WORK}/debian-binary"
  (cd "${DEBIAN_DIR}" && tar --format=ustar -czf "${AR_WORK}/control.tar.gz" ./control ./postinst ./prerm)
  (cd "${STAGE_DIR}" && tar --format=ustar --exclude='./DEBIAN' -czf "${AR_WORK}/data.tar.gz" ./opt ./usr)

  # Use `ar rcS` (capital S) so macOS BSD ar does NOT prepend __.SYMDEF SORTED,
  # because dpkg strictly requires debian-binary as the first archive member.
  (cd "${AR_WORK}" && ar rcS "${OUT_DEB}" debian-binary control.tar.gz data.tar.gz)
fi

echo "[OK] Built Linux package: ${OUT_DEB} ($(du -h "${OUT_DEB}" | awk '{print $1}'))"
echo "Transfer to Raspberry Pi 4 and install with:"
echo "  scp ${OUT_DEB} <user>@<pi-ip>:~/"
echo "  ssh <user>@<pi-ip> 'sudo apt install -y ~/${PKG_NAME}_${PKG_VERSION}_${PKG_ARCH}.deb && sudo pihole-stack setup'"
