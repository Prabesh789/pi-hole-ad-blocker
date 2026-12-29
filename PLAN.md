# Raspberry Pi 4 (Ubuntu + Docker) Pi-hole Ad Blocker — Master Plan

## 1. Project Goal
Deploy a whole-home, network-level ad and tracker blocker on a **Raspberry Pi 4 running Ubuntu** using **Docker Compose**, combining:
1. **Pi-hole v6 (`pihole/pihole:latest`)** — DNS filtering engine + official built-in admin panel.
2. **Pi-hole Command Center (`./dashboard`)** — A modern, responsive React + Tailwind CSS companion skeleton UI with live stats, 1-click pause controls, query log explorer, blocklist manager, and interactive setup checklist (pre-wired for Pi-hole v6 REST API with local Skeleton/Demo Mode).
3. **Optional Unbound (`--profile unbound`)** — Local recursive DNS resolver for zero third-party DNS dependency.

---

## 2. System Architecture

```text
[Phones / Laptops / Smart TVs / IoT]
                 │
           DNS Queries (UDP/TCP 53)
                 ▼
       [Home Router (LAN DHCP)]  ──► Assigns Pi 4 Static IP as Primary DNS
                 │
                 ▼
┌───────────────────────────────────────────────────────────┐
│              Raspberry Pi 4 (Ubuntu + Docker)             │
│                                                           │
│  ┌─────────────────────┐      ┌────────────────────────┐  │
│  │ Companion Dashboard │      │       Pi-hole v6       │  │
│  │ (React + Nginx :80) │─────►│  DNS :53 / Admin :8080 │  │
│  │ /pihole-api/* proxy │      │  ./etc-pihole volume   │  │
│  └─────────────────────┘      └───────────┬────────────┘  │
│                                           │               │
│                                           ▼               │
│                           [Upstream DNS: Cloudflare /     │
│                            Quad9 / Optional Unbound :5335]│
└───────────────────────────────────────────────────────────┘
```

---

## 3. Prerequisites Checklist
- [ ] Raspberry Pi 4 (2GB / 4GB / 8GB) running **Ubuntu 22.04 LTS or 24.04 LTS (64-bit)**
- [ ] Connected to home router via **Ethernet** (recommended) or Wi-Fi
- [ ] SSH access with `sudo` privileges
- [ ] Router admin IP (`192.168.1.1` / `192.168.0.1`) and login credentials
- [ ] Git installed on the Pi (`sudo apt install -y git`)

---

## 4. Implementation Phases

### Phase 1: Prepare Ubuntu & Reserve Static IP
- [ ] SSH into your Raspberry Pi 4:
  ```bash
  ssh <your-ubuntu-user>@<your-pi-ip>
  ```
- [ ] Check Ubuntu version & IP address:
  ```bash
  lsb_release -a
  ip -brief addr
  ```
- [ ] Update Ubuntu packages:
  ```bash
  sudo apt update && sudo apt upgrade -y
  sudo apt install -y git curl
  ```
- [ ] Reserve the Pi 4's IP address in your router's **DHCP Reservation / Static Lease** settings (e.g., `192.168.1.50`).

### Phase 2: Clone Project & Run Ubuntu Prep Script
Ubuntu's `systemd-resolved` listens on port 53 (`127.0.0.53:53`) by default, which conflicts with Pi-hole. The prep script fixes that cleanly, installs Docker Engine + Compose if missing, and configures UFW rules if active.

- [ ] Clone this repository onto your Pi 4:
  ```bash
  git clone https://github.com/Prabesh789/pi-hole-ad-blocker.git
  cd pi-hole-ad-blocker
  ```
- [ ] Run the preparation script:
  ```bash
  chmod +x scripts/prepare-ubuntu.sh
  sudo ./scripts/prepare-ubuntu.sh
  ```
- [ ] If Docker was freshly installed, log out and SSH back in so your user's `docker` group membership takes effect.
- [ ] Confirm port 53 is free (should return empty):
  ```bash
  sudo ss -lntup 'sport = :53'
  ```

### Phase 3: Configure Environment & Launch Docker Stack
- [ ] Create your `.env` file from the template:
  ```bash
  cp .env.example .env
  nano .env
  ```
- [ ] Set:
  - `TZ` (e.g., `America/New_York`)
  - `PIHOLE_PASSWORD` (strong password for Pi-hole Admin & API)
  - `PIHOLE_UPSTREAMS` (`1.1.1.1;1.0.0.1` or `9.9.9.9;149.112.112.112`)
  - Ports (`DASHBOARD_PORT=80`, `PIHOLE_WEB_PORT=8080`, `PIHOLE_HTTPS_PORT=8443`)
- [ ] Build and start the stack:
  ```bash
  docker compose up -d --build
  ```
- [ ] Verify both containers are healthy and running:
  ```bash
  docker compose ps
  docker compose logs --tail=50 pihole
  ```
- [ ] Open the UIs in your browser:
  - **Companion Command Center UI:** `http://<PI_IP>`
  - **Official Pi-hole v6 Admin UI:** `http://<PI_IP>:8080/admin`

### Phase 4: Single-Device Verification (Safe Test)
Before changing your router, test DNS blocking on one device (your Mac or phone):

- [ ] Run the verification script from your Mac:
  ```bash
  chmod +x scripts/verify-dns.sh
  ./scripts/verify-dns.sh <PI_IP>
  ```
- [ ] Temporarily set your Mac's DNS (**System Settings → Network → Details → DNS**) to `<PI_IP>`.
- [ ] Confirm:
  - Normal domains resolve (`example.com`, `github.com`).
  - Ad/tracker domains return `0.0.0.0` (`doubleclick.net`, `googleadservices.com`).
  - Live queries appear in Pi-hole **Query Log** and the Companion Dashboard.

### Phase 5: Whole-Home Router Rollout
See [`docs/ROUTER_SETUP.md`](./docs/ROUTER_SETUP.md) for detailed instructions and pitfalls.

- [ ] Open router admin panel → **LAN / DHCP Settings**.
- [ ] Set **Primary DNS** to `<PI_IP>`.
- [ ] Leave **Secondary DNS** blank (or set to `<PI_IP>` — never set `8.8.8.8` or `1.1.1.1` as secondary).
- [ ] Save changes and reconnect devices (toggle Wi-Fi off/on or reboot router).
- [ ] Confirm multiple devices show up as individual clients in Pi-hole.

### Phase 6: Curated Blocklists & Backups
- [ ] Export a baseline backup in Pi-hole Admin (**Settings → Teleporter**) or run the automated backup script:
  ```bash
  ./scripts/backup.sh
  ```
- [ ] Apply curated low-breakage blocklists (HaGeZi Multi Light + OISD Small) and refresh Gravity automatically (or from the Companion Dashboard **Blocklists & Rules → Update Gravity**):
  ```bash
  ./scripts/apply-blocklists.sh
  ```
- [ ] Back up `./etc-pihole` periodically (`./scripts/backup.sh` keeps the latest 7 archives + Teleporter export and supports `./scripts/backup.sh --restore <archive>`).

### Phase 7: Optional Upgrades (Roadmap)
- [ ] **Local Recursive DNS (`Unbound` — config & multi-arch image ready):**
  1. Start with `docker compose --profile unbound up -d` (uses `klutchell/unbound:latest` with hardened `unbound/pi-hole.conf`).
  2. Set `PIHOLE_UPSTREAMS=172.28.0.10#53` in `.env`.
  3. Restart Pi-hole: `docker compose up -d pihole`.
- [ ] **Tailscale VPN:** Install Tailscale on the Pi 4 and set it as your Tailnet Global Nameserver for ad blocking on mobile data / travel Wi-Fi.
- [x] **Full Live API & Phase 8 Observability in Dashboard:** Companion Dashboard is wired to Pi-hole v6 REST API with CSRF + SID session persistence, 15s auto-sync, 3s Query Log Live Tail, server-side query search/pagination, per-client drilldown, Pi 4 CPU/RAM/Temp telemetry, Upstream DNS & Query Type breakdowns, Local DNS records manager, and 1-click Teleporter `.zip` backup download.

---

## 5. Maintenance & Updates
```bash
# Safe backup + pull latest images + rebuild/restart stack
./scripts/update-stack.sh

# View logs
docker compose logs -f pihole
```

---

## 6. Rollback Plan (If Internet Breaks)
1. On your Mac/phone, switch DNS back to **Automatic** (or `1.1.1.1`).
2. In your router's **LAN / DHCP Settings**, revert DNS to Automatic / ISP default.
3. On the Pi 4, inspect container status and port 53:
   ```bash
   docker compose ps
   docker compose logs --tail=100 pihole
   sudo ss -lntup 'sport = :53'
   ```
