# Raspberry Pi 4 (Ubuntu) — Copy-Paste Setup Guide

Everything you need to install, connect live data, verify, and manage **Pi-hole Command Center** on a **Raspberry Pi 4 running Ubuntu 22.04 / 24.04 LTS (64-bit)**.

---

## Option 1: One-Command Automated Setup (Fastest)

SSH into your Raspberry Pi 4 and run:

```bash
curl -fsSL https://raw.githubusercontent.com/Prabesh789/pi-hole-ad-blocker/main/scripts/setup-pi.sh | sudo bash
```

Or enable **local recursive DNS (Unbound)** and set your own password in one shot:

```bash
curl -fsSL https://raw.githubusercontent.com/Prabesh789/pi-hole-ad-blocker/main/scripts/setup-pi.sh | sudo bash -s -- --unbound --password 'YourStrongPassword!'
```

### What `setup-pi.sh` automates:
1. Installs host prerequisites (`git`, `curl`, `ca-certificates`, `dnsutils`, `python3`, `openssl`).
2. Clones/updates the repository in `/opt/pi-hole-ad-blocker`.
3. Disables Ubuntu's `systemd-resolved` stub listener on port `53`, fixes `/etc/resolv.conf`, installs Docker Engine + Compose plugin if missing, and opens UFW ports (`53`, `80`, `8080`, `8443`).
4. Auto-detects your timezone and creates `/opt/pi-hole-ad-blocker/.env` (`chmod 600`) with a generated strong password (unless `--password` is provided).
5. Builds and starts `pihole` + `pihole-dashboard` (plus `unbound` at `172.28.0.10#53` when `--unbound` is used).
6. Waits for the Pi-hole v6 API, subscribes curated blocklists (`HaGeZi Multi Light` + `OISD Small`), refreshes Gravity, creates a baseline backup, installs the `pihole-stack` CLI, runs a local DNS self-check, and prints your URLs and password.

### Installer Flags
| Flag | Description |
| :--- | :--- |
| `--password <secret>` | Set your Pi-hole Admin & Live API password (auto-generated if omitted) |
| `--tz <timezone>` | Set timezone, e.g. `America/New_York` (auto-detected if omitted) |
| `--unbound` | Enable local recursive DNS (`klutchell/unbound` at `172.28.0.10#53`) |
| `--strict-blocklists` | Use stricter blocklists (`HaGeZi Pro` + `EasyPrivacy`) instead of balanced |
| `--skip-blocklists` | Skip initial curated blocklist seeding |
| `--dir <path>` | Override install directory (default `/opt/pi-hole-ad-blocker`) |
| `--force-env` | Regenerate `.env` even if one already exists |

---

## Option 2: Install as a Debian / Ubuntu Linux Package (`.deb`)

Build the `.deb` package on your Mac or Linux machine:

```bash
./packaging/build-deb.sh 1.0.0
# Output: dist/pihole-command-center_1.0.0_all.deb
```

Transfer to your Raspberry Pi 4 and install with `apt`:

```bash
scp dist/pihole-command-center_1.0.0_all.deb <ubuntu-user>@<YOUR_PI_IP>:~/
ssh <ubuntu-user>@<YOUR_PI_IP> 'sudo apt install -y ~/pihole-command-center_1.0.0_all.deb && sudo pihole-stack setup'
```

*(Append `--unbound` or `--password 'YourStrongPassword!'` after `sudo pihole-stack setup` if desired.)*

---

## Option 3: Manual Git Clone on the Raspberry Pi 4

```bash
git clone https://github.com/Prabesh789/pi-hole-ad-blocker.git
cd pi-hole-ad-blocker
sudo ./scripts/setup-pi.sh
```

---

## Post-Setup Steps (Go Live Across Your Home Network)

### 1. Open the Live Dashboard
- **Companion Command Center UI:** `http://<YOUR_PI_IP>`
  - Click **Connect Live API** and enter the `PIHOLE_PASSWORD` printed at the end of setup (or run `sudo grep PIHOLE_PASSWORD /opt/pi-hole-ad-blocker/.env` on the Pi).
  - Live Pi 4 CPU/RAM/Temp telemetry, 24h traffic, upstreams, query types, Query Log search + 3s Live Tail, Blocklists + Gravity Update, Local DNS, and 1-click Teleporter backups will all activate immediately.
- **Official Pi-hole v6 Admin UI:** `http://<YOUR_PI_IP>:8080/admin`

### 2. Verify DNS Blocking From Your Mac
```bash
./scripts/verify-dns.sh <YOUR_PI_IP>
```
Confirm:
- `example.com` and `github.com` resolve to real IP addresses.
- `doubleclick.net` and `googleadservices.com` return `0.0.0.0`.
- Both web UIs respond with HTTP `200`/`302`.

### 3. Point Your Router to the Raspberry Pi 4
1. In your router admin panel, reserve `<YOUR_PI_IP>` as a **Static IP / DHCP Reservation** for your Pi 4.
2. Under **LAN / DHCP Settings**, set **Primary DNS** to `<YOUR_PI_IP>` and leave **Secondary DNS** blank (never set `8.8.8.8` or `1.1.1.1` as secondary).
3. Toggle Wi-Fi off/on on your devices (or reboot the router). See [ROUTER_SETUP.md](./ROUTER_SETUP.md) for IPv6, DoH, and Apple Private Relay tips.

---

## Daily Management CLI (`pihole-stack`)

Available globally on the Raspberry Pi 4 after setup:

```bash
pihole-stack info                  # Show Pi LAN IP, Companion UI & Admin UI URLs
pihole-stack status                # Show Docker container status & healthchecks
pihole-stack logs                  # Follow Pi-hole logs (or: pihole-stack logs dashboard)
pihole-stack restart               # Restart stack
pihole-stack backup                # Create ./etc-pihole tar.gz + Teleporter zip backup
pihole-stack restore <archive>     # Restore ./etc-pihole from a backup archive
pihole-stack blocklists            # Re-apply curated blocklists & refresh Gravity
pihole-stack update                # Backup, pull latest images, rebuild & restart
pihole-stack verify                # Verify local DNS resolution, ad blocking & UIs
```

---

## Troubleshooting & Emergency Rollback

```bash
# Check containers & port 53 binding on the Pi 4
pihole-stack status
pihole-stack logs
sudo ss -lntup 'sport = :53'

# View your saved password
sudo grep PIHOLE_PASSWORD /opt/pi-hole-ad-blocker/.env
```

If DNS ever stops working on your network:
1. Temporarily set DNS on your laptop/phone to `1.1.1.1` (or Automatic).
2. Revert your router's **LAN / DHCP DNS** back to **Automatic (ISP)**.
3. Inspect logs with `pihole-stack logs` and restore a previous backup if needed with `pihole-stack restore /opt/pi-hole-ad-blocker/backups/<file>.tar.gz`.
