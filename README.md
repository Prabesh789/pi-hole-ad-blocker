# Pi-hole Ad Blocker (Raspberry Pi 4 — Ubuntu + Docker)

A complete, Dockerized **Pi-hole v6** whole-home ad & tracker blocker designed for a **Raspberry Pi 4 running Ubuntu**, bundled with a modern **Companion Command Center Dashboard UI** (React + TypeScript + Tailwind CSS), Ubuntu port-53 setup automation, and DNS verification tooling.

## Features

- **Docker Compose Stack (`docker-compose.yml`):**
  - `pihole` — Official **Pi-hole v6** (`pihole/pihole:latest`, ARM64-ready) serving DNS on port `53` and official Admin UI on port `8080`.
  - `dashboard` — Sleek dark-mode **Companion Command Center UI** served via Nginx on port `80` with a built-in `/pihole-api/` reverse proxy to Pi-hole v6.
  - `unbound` *(optional profile)* — Local recursive DNS resolver (`docker compose --profile unbound up -d`).
- **Ubuntu Port-53 Automation (`scripts/prepare-ubuntu.sh`):** Safely disables `systemd-resolved`'s `DNSStubListener`, fixes `/etc/resolv.conf`, installs Docker if needed, and configures UFW firewall rules.
- **Skeleton Dashboard UI (`dashboard/`):** Works immediately on your Mac in interactive **Skeleton / Demo Mode** (`npm run dev`) and connects to Pi-hole v6's REST API once deployed via Docker Compose.
- **DNS Verification Script (`scripts/verify-dns.sh`):** One-command verification of domain resolution, ad-blocking (`0.0.0.0`), Dashboard UI, and Pi-hole Admin UI.

## Project Structure

```text
pi-hole-ad-blocker/
├── PLAN.md                   # Complete phase-by-phase Docker + Ubuntu build plan
├── README.md                 # Project overview & quick start
├── docker-compose.yml        # Pi-hole v6 + Companion Dashboard + Unbound (with healthchecks)
├── .env.example              # Environment template (copy to .env)
├── unbound/
│   └── pi-hole.conf          # Hardened recursive DNS config for klutchell/unbound
├── docs/
│   ├── ROUTER_SETUP.md       # Router DHCP/DNS rollout guide & troubleshooting
│   └── UI_GUIDE.md           # Companion Dashboard & Pi-hole v6 UI guide
├── scripts/
│   ├── prepare-ubuntu.sh     # Ubuntu Pi 4 port-53, Docker & UFW prep script
│   ├── verify-dns.sh         # Mac-side DNS & UI verification script
│   ├── apply-blocklists.sh   # Subscribe curated blocklists via v6 API + update Gravity
│   ├── backup.sh             # Backup & restore ./etc-pihole + Teleporter export
│   └── update-stack.sh       # Safe pre-update backup, image pull & rebuild
└── dashboard/                # Companion Dashboard App (React + Vite + Tailwind)
    ├── Dockerfile            # Multi-stage Node build -> lightweight nginx:alpine
    ├── nginx.conf            # SPA routing + /pihole-api/ proxy (with Gravity timeout)
    ├── tests/                # Unit tests for Pi-hole v6 API client
    └── src/                  # Typed React UI, full Pi-hole v6 API client & Demo Mode
```

## Quick Start

### 1. Preview the Companion Dashboard Locally (On Your Mac)
```bash
cd dashboard
npm install
npm run dev
```
Open `http://localhost:5173` to explore the **Command Center UI** (runs in interactive Demo Mode until connected to a live Pi-hole instance).

### 2. Deploy on Your Raspberry Pi 4 (Ubuntu)
```bash
# On the Raspberry Pi 4
git clone https://github.com/Prabesh789/pi-hole-ad-blocker.git
cd pi-hole-ad-blocker

# Free port 53 (systemd-resolved), ensure Docker is installed, open UFW ports
chmod +x scripts/prepare-ubuntu.sh
sudo ./scripts/prepare-ubuntu.sh

# Configure secrets & timezone
cp .env.example .env
nano .env

# Build and start Pi-hole + Companion Dashboard
docker compose up -d --build
```

### 3. Verify From Your Mac
```bash
chmod +x scripts/verify-dns.sh
./scripts/verify-dns.sh <YOUR_PI_IP>
```

### 4. Access the UIs
- **Companion Dashboard UI:** `http://<YOUR_PI_IP>`
- **Official Pi-hole v6 Admin UI:** `http://<YOUR_PI_IP>:8080/admin`

## Documentation
- [Master Implementation Plan](./PLAN.md)
- [Router DNS Setup Guide](./docs/ROUTER_SETUP.md)
- [Dashboard & UI Guide](./docs/UI_GUIDE.md)
