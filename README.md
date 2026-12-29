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
├── packaging/
│   └── build-deb.sh          # Build Ubuntu/Debian .deb package (pihole-command-center)
├── scripts/
│   ├── setup-pi.sh           # One-command automated Raspberry Pi 4 Ubuntu installer
│   ├── pihole-stack          # System-wide CLI helper (status, logs, backup, update, verify)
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

### Option A: One-Command Automated Setup on Raspberry Pi 4 (Fastest)
SSH into your Raspberry Pi 4 (Ubuntu 22.04 / 24.04 LTS) and run:
```bash
curl -fsSL https://raw.githubusercontent.com/Prabesh789/pi-hole-ad-blocker/main/scripts/setup-pi.sh | sudo bash
```
Or enable **local recursive DNS (Unbound)** and set your own password in one shot:
```bash
curl -fsSL https://raw.githubusercontent.com/Prabesh789/pi-hole-ad-blocker/main/scripts/setup-pi.sh | sudo bash -s -- --unbound --password 'YourStrongPassword!'
```
This automatically installs dependencies, frees port `53` (`systemd-resolved`), installs Docker, generates `.env` (with `chmod 600`), builds & launches the containers, seeds curated blocklists, takes a baseline backup, installs the `pihole-stack` CLI, and prints your Dashboard URL and password.

### Option B: Install as a Debian / Ubuntu Linux Package (`.deb`)
Build the `.deb` package on your Mac or Linux machine:
```bash
./packaging/build-deb.sh 1.0.0
# Output: dist/pihole-command-center_1.0.0_all.deb
```
Copy to your Raspberry Pi 4 and install with `apt`:
```bash
scp dist/pihole-command-center_1.0.0_all.deb <ubuntu-user>@<YOUR_PI_IP>:~/
ssh <ubuntu-user>@<YOUR_PI_IP> 'sudo apt install -y ~/pihole-command-center_1.0.0_all.deb && sudo pihole-stack setup'
```

### Option C: Manual Git Clone on Raspberry Pi 4
```bash
# On the Raspberry Pi 4
git clone https://github.com/Prabesh789/pi-hole-ad-blocker.git
cd pi-hole-ad-blocker
sudo ./scripts/setup-pi.sh
```

### Managing Your Pi-hole Stack
Once installed, manage everything from anywhere on the Pi 4 with `pihole-stack`:
```bash
pihole-stack info        # Show Pi IP, Dashboard URL & Admin URL
pihole-stack status      # Show container status & health
pihole-stack logs        # Follow Pi-hole logs
pihole-stack backup      # Archive ./etc-pihole + Teleporter zip
pihole-stack update      # Backup, pull latest images & rebuild
pihole-stack verify      # Verify DNS resolution, ad blocking & UIs
```

### Preview or Develop the Companion Dashboard Locally (On Your Mac)
```bash
cd dashboard
npm install
npm run dev
# Or point your local dev UI directly at your live Raspberry Pi 4:
# VITE_PIHOLE_TARGET=http://<YOUR_PI_IP>:8080 npm run dev
```
Open `http://localhost:5173` to explore the **Command Center UI** (runs in interactive Demo Mode until connected to a live Pi-hole instance).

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
