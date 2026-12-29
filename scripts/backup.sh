#!/usr/bin/env bash
set -euo pipefail

# Backup & restore helper for Pi-hole v6 persistent config (./etc-pihole)
# Usage:
#   ./scripts/backup.sh                         # Create backup in ./backups/ (keeps last 7)
#   ./scripts/backup.sh --keep 14               # Keep last 14 backups
#   ./scripts/backup.sh --restore <archive.tar.gz>

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
DATA_DIR="${ROOT_DIR}/etc-pihole"
BACKUP_DIR="${ROOT_DIR}/backups"
KEEP_COUNT=7
RESTORE_ARCHIVE=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --keep)
      KEEP_COUNT="${2:?--keep requires a number}"
      shift 2
      ;;
    --restore)
      RESTORE_ARCHIVE="${2:?--restore requires an archive path}"
      shift 2
      ;;
    -h|--help)
      echo "Usage:"
      echo "  $0 [--keep N]"
      echo "  $0 --restore <backups/pihole-backup-YYYYMMDD-HHMMSS.tar.gz>"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

mkdir -p "${BACKUP_DIR}"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"

if [[ -n "${RESTORE_ARCHIVE}" ]]; then
  if [[ ! -f "${RESTORE_ARCHIVE}" ]]; then
    echo "[ERROR] Backup archive not found: ${RESTORE_ARCHIVE}" >&2
    exit 1
  fi

  echo "=== Restoring Pi-hole data from ${RESTORE_ARCHIVE} ==="
  if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx 'pihole'; then
    echo "Stopping pihole container before restore..."
    (cd "${ROOT_DIR}" && docker compose stop pihole)
  fi

  if [[ -d "${DATA_DIR}" ]]; then
    PRE_RESTORE="${BACKUP_DIR}/pre-restore-${TIMESTAMP}.tar.gz"
    echo "Saving safety snapshot of current ./etc-pihole -> ${PRE_RESTORE}"
    tar -czf "${PRE_RESTORE}" -C "${ROOT_DIR}" etc-pihole
    rm -rf "${DATA_DIR}"
  fi

  tar -xzf "${RESTORE_ARCHIVE}" -C "${ROOT_DIR}"
  echo "[OK] Restored ./etc-pihole from ${RESTORE_ARCHIVE}"

  if command -v docker >/dev/null 2>&1; then
    echo "Starting pihole container..."
    (cd "${ROOT_DIR}" && docker compose up -d pihole)
  fi
  exit 0
fi

if [[ ! -d "${DATA_DIR}" ]]; then
  echo "[ERROR] ${DATA_DIR} does not exist yet. Start Pi-hole first with 'docker compose up -d'." >&2
  exit 1
fi

ARCHIVE_PATH="${BACKUP_DIR}/pihole-backup-${TIMESTAMP}.tar.gz"
echo "=== Backing up ./etc-pihole -> ${ARCHIVE_PATH} ==="
tar -czf "${ARCHIVE_PATH}" -C "${ROOT_DIR}" etc-pihole
echo "[OK] Created archive ($(du -h "${ARCHIVE_PATH}" | awk '{print $1}'))"

# Also create a Pi-hole v6 Teleporter zip if the container is running
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx 'pihole'; then
  TELEPORTER_ZIP="${BACKUP_DIR}/pihole-teleporter-${TIMESTAMP}.zip"
  if docker exec pihole pihole-FTL --teleporter >/dev/null 2>&1; then
    LATEST_TP=$(docker exec pihole sh -c 'ls -t /etc/pihole/pi-hole*teleporter*.zip 2>/dev/null | head -n 1' || true)
    if [[ -n "${LATEST_TP}" ]]; then
      docker cp "pihole:${LATEST_TP}" "${TELEPORTER_ZIP}"
      docker exec pihole rm -f "${LATEST_TP}" || true
      echo "[OK] Exported Pi-hole v6 Teleporter archive -> ${TELEPORTER_ZIP}"
    fi
  fi
fi

# Retention pruning for tar.gz backups
mapfile -t OLD_BACKUPS < <(ls -1t "${BACKUP_DIR}"/pihole-backup-*.tar.gz 2>/dev/null | tail -n +"$((KEEP_COUNT + 1))" || true)
if [[ ${#OLD_BACKUPS[@]} -gt 0 ]]; then
  echo "Pruning ${#OLD_BACKUPS[@]} old backup(s) (keeping latest ${KEEP_COUNT})..."
  rm -f "${OLD_BACKUPS[@]}"
fi

echo "=== Backup complete ==="
