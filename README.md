# Pi-hole Ad Blocker (Raspberry Pi 4 — Ubuntu + Docker)

A complete, Dockerized **Pi-hole v6** whole-home ad & tracker blocker designed for a **Raspberry Pi 4 running Ubuntu**, bundled with a full live-API **Companion Command Center Dashboard UI** (React + TypeScript + Tailwind CSS), one-command Raspberry Pi installer, Debian/Ubuntu `.deb` packager, optional **Unbound** recursive DNS, and backup/verification tooling.

---

## Copy-Paste Setup on Your Raspberry Pi 4 (Ubuntu 22.04 / 24.04 LTS)

### Option 1: One-Command Automated Setup (Fastest)
SSH into your Raspberry Pi 4 and run:
```bash
curl -fsSL https://raw.githubusercontent.com/Prabesh789/pi-hole-ad-blocker/main/scripts/setup-pi.sh | sudo bash
```
Or enable **local recursive DNS (Unbound)** and set your own password in one shot:
```bash
curl -fsSL https://raw.githubusercontent.com/Prabesh789/pi-hole-ad-blocker/main/scripts/setup-pi.sh | sudo bash -s -- --unbound --password 'YourStrongPassword!'
```
**What this automates:** installs dependencies (`git`, `curl`, `dnsutils`, `python3`, `openssl`), clones to `/opt/pi-hole-ad-blocker`, frees port `53` (`systemd-resolved`), installs Docker + Compose, auto-detects timezone and creates `.env` (`chmod 600`) with a strong password, builds & launches containers, subscribes curated blocklists (`HaGeZi Multi Light` + `OISD Small`), takes a baseline backup, installs the `pihole-stack` CLI, verifies DNS blocking, and prints your URLs + password.

### Option 2: Install as a Debian / Ubuntu Linux Package (`.deb`)
Build the `.deb` package on your Mac or Linux machine:
```bash
./packaging/build-deb.sh 1.0.0
# Output: dist/pihole-command-center_1.0.0_all.deb
```
Copy it to your Raspberry Pi 4 and install with `apt`:
```bash
scp dist/pihole-command-center_1.0.0_all.deb <ubuntu-user>@<YOUR_PI_IP>:~/
ssh <ubuntu-user>@<YOUR_PI_IP> 'sudo apt install -y ~/pihole-command-center_1.0.0_all.deb && sudo pihole-stack setup'
```

### Option 3: Manual Git Clone on Raspberry Pi 4
```bash
git clone https://github.com/Prabesh789/pi-hole-ad-blocker.git
cd pi-hole-ad-blocker
sudo ./scripts/setup-pi.sh
```

---

## After Setup Completes

1. **Open the live UIs:**
   - **Companion Dashboard UI:** `http://<YOUR_PI_IP>` → click **Connect Live API** and enter your `PIHOLE_PASSWORD` (printed at the end of setup or saved in `/opt/pi-hole-ad-blocker/.env`).
   - **Official Pi-hole v6 Admin UI:** `http://<YOUR_PI_IP>:8080/admin`
2. **Verify from your Mac:**
   ```bash
   ./scripts/verify-dns.sh <YOUR_PI_IP>
   ```
3. **Roll out to your whole home:** Reserve `<YOUR_PI_IP>` as a static DHCP lease in your router, then set your router's **LAN / DHCP Primary DNS** to `<YOUR_PI_IP>` (leave Secondary DNS blank — see [docs/ROUTER_SETUP.md](./docs/ROUTER_SETUP.md)).
4. **Daily management on the Pi 4:**
   ```bash
   pihole-stack info        # Show Pi IP, Dashboard URL & Admin URL
   pihole-stack status      # Show container status & health
   pihole-stack logs        # Follow Pi-hole logs
   pihole-stack backup      # Archive ./etc-pihole + Teleporter zip
   pihole-stack update      # Backup, pull latest images & rebuild
   pihole-stack verify      # Verify DNS resolution, ad blocking & UIs
   ```

---

## Features

- **Docker Compose Stack (`docker-compose.yml`):**
  - `pihole` — Official **Pi-hole v6** (`pihole/pihole:latest`, ARM64-ready) with healthcheck, serving DNS on port `53` and official Admin UI on port `8080`.
  - `dashboard` — Dark-mode **Companion Command Center UI** served via Nginx on port `80` with `/pihole-api/` reverse proxy and live Pi-hole v6 API integration (Pi 4 CPU/RAM/Temp telemetry, 24h traffic, upstreams & query types, server-side Query Log search + 3s Live Tail, per-client drilldown, blocklist + Gravity management, Local DNS records, and 1-click Teleporter `.zip` backup).
  - `unbound` *(optional profile)* — Multi-arch ARM64/AMD64 local recursive DNS (`klutchell/unbound:latest` at `172.28.0.10#53`) with hardened `unbound/pi-hole.conf`.
- **One-Command Installer & `.deb` Packager:** Automated Raspberry Pi 4 Ubuntu setup (`scripts/setup-pi.sh`), global `pihole-stack` CLI, and native `.deb` package builder (`packaging/build-deb.sh`).
- **Local Mac Development / Demo Mode:** Preview the UI offline or proxy straight to your live Pi 4:
  ```bash
  cd dashboard
  npm install
  npm run dev
  # Or point local dev UI directly at your live Raspberry Pi 4:
  # VITE_PIHOLE_TARGET=http://<YOUR_PI_IP>:8080 npm run dev
  ```

---

## Project Structure

```text
pi-hole-ad-blocker/
├── PLAN.md                      # Complete phase-by-phase Docker + Ubuntu build plan
├── README.md                    # Project overview & copy-paste Raspberry Pi 4 setup
├── docker-compose.yml           # Pi-hole v6 + Companion Dashboard + Unbound (with healthchecks)
├── .env.example                 # Environment template (copy to .env)
├── unbound/
│   └── pi-hole.conf             # Hardened recursive DNS config for klutchell/unbound
├── docs/
│   ├── RASPBERRY_PI_SETUP.md    # Full copy-paste Pi 4 setup, CLI & troubleshooting guide
│   ├── ROUTER_SETUP.md          # Router DHCP/DNS rollout guide & troubleshooting
│   └── UI_GUIDE.md              # Companion Dashboard & Pi-hole v6 UI guide
├── packaging/
│   └── build-deb.sh             # Build Ubuntu/Debian .deb package (pihole-command-center)
├── scripts/
│   ├── setup-pi.sh              # One-command automated Raspberry Pi 4 Ubuntu installer
│   ├── pihole-stack             # System-wide CLI helper (status, logs, backup, update, verify)
│   ├── prepare-ubuntu.sh        # Ubuntu Pi 4 port-53, Docker & UFW prep script
│   ├── verify-dns.sh            # Mac-side DNS & UI verification script
│   ├── apply-blocklists.sh      # Subscribe curated blocklists via v6 API + update Gravity
│   ├── backup.sh                # Backup & restore ./etc-pihole + Teleporter export
│   └── update-stack.sh          # Safe pre-update backup, image pull & rebuild
└── dashboard/                   # Companion Dashboard App (React + Vite + Tailwind)
    ├── Dockerfile               # Multi-stage Node build -> lightweight nginx:alpine
    ├── nginx.conf               # SPA routing + /pihole-api/ proxy (with Gravity timeout)
    ├── tests/                   # Unit tests for Pi-hole v6 API client
    └── src/                     # Typed React UI, full Pi-hole v6 API client & Demo Mode
```

## Documentation
- [Raspberry Pi 4 Copy-Paste Setup Guide](./docs/RASPBERRY_PI_SETUP.md)
- [Master Implementation Plan](./PLAN.md)
- [Router DNS Setup Guide](./docs/ROUTER_SETUP.md)
- [Dashboard & UI Guide](./docs/UI_GUIDE.md)
