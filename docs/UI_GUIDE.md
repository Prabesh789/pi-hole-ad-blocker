# Companion Dashboard & UI Guide

This project gives you **two complementary web interfaces**:

| Interface | Default URL | Purpose |
| :--- | :--- | :--- |
| **Pi-hole Command Center** *(Companion UI)* | `http://<PI_IP>` (port `80`) | Clean, modern daily driver: KPI overview, 24h traffic chart, 1-click pause timers, searchable query log, blocklist cards, and interactive Pi 4 setup checklist. |
| **Official Pi-hole v6 Admin** | `http://<PI_IP>:8080/admin` | Full low-level administration: Teleporter backups, DHCP server, regex rules, group management, Gravity updates, and full system diagnostics. |

## Running the Companion UI Locally (Skeleton / Demo Mode)
You can develop and preview the UI on your Mac before deploying to the Raspberry Pi 4:

```bash
cd dashboard
npm install
npm run dev
```

When no live Pi-hole backend is reachable at `/pihole-api/`, the dashboard automatically activates **Skeleton Preview Mode** using realistic sample metrics so every view, filter, pause timer, allow/block action, and checklist item works interactively.

## Connecting to Live Pi-hole v6 in Docker
When launched with `docker compose up -d --build`:
1. `dashboard/nginx.conf` proxies `/pihole-api/*` directly to `http://pihole:80/api/*` over the internal Docker bridge network (`pihole_net`), avoiding browser CORS issues.
2. Click **Connect Live API** in the top bar (or authenticate with your `PIHOLE_PASSWORD`) to request a Pi-hole v6 session ID (`POST /pihole-api/auth`) and pull live summary stats (`GET /pihole-api/stats/summary`), blocking state (`GET/POST /pihole-api/dns/blocking`), and recent queries (`GET /pihole-api/queries`).

## Customizing the Skeleton App
- `dashboard/src/App.tsx` — Layout, views (Overview, Query Log, Blocklists, Setup Checklist), and interactive controls.
- `dashboard/src/services/piholeApi.ts` — Typed Pi-hole v6 REST API client with Demo Mode fallback.
- `dashboard/src/data/mockData.ts` — Sample data and interactive checklist steps.
