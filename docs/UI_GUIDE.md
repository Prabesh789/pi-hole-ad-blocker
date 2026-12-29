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
1. `dashboard/nginx.conf` proxies `/pihole-api/*` directly to `http://pihole:80/api/*` over the internal Docker bridge network (`pihole_net`), avoiding browser CORS issues and allowing long-running Gravity updates (`proxy_read_timeout 180s`).
2. Click **Connect Live API** in the top bar and enter your `PIHOLE_PASSWORD` to authenticate (`POST /pihole-api/auth`). Your session is stored in `sessionStorage` and auto-syncs every 15 seconds (toggleable).
3. In Live Mode, the dashboard drives real Pi-hole v6 endpoints (sending `X-FTL-SID` and `X-FTL-CSRF` session headers):
   - **Overview:** `GET /stats/summary`, `GET/POST /dns/blocking`, `GET /history`, `GET /stats/upstreams`, `GET /stats/query_types`, `GET /stats/top_domains?blocked=true`, `GET /stats/top_clients` (clickable for per-client drilldown), plus live Pi 4 telemetry (`GET /info/system`, `/info/sensors`, `/info/version`)
   - **Query Log:** Server-side search & cursor pagination (`GET /queries?domain=...&client=...&length=...&cursor=...`), toggleable 3-second **Live Tail**, and 1-click Allow/Block via `POST /domains/{allow|deny}/exact`
   - **Blocklists & Rules:** `GET/POST/PUT /lists`, `GET/POST/DELETE /domains`, and 1-click **Update Gravity** via `POST /action/gravity`
   - **Local DNS & Backup:** Custom LAN hostnames via `GET/PUT/DELETE /config/dns/hosts`, Pi 4 engine health diagnostics, and 1-click **Teleporter Backup (.zip)** download via `GET /teleporter`
   - **Session Safety:** Clean logout (`DELETE /auth`) and automatic re-auth prompt on HTTP 401 session expiry.

## Customizing the Skeleton App
- `dashboard/src/App.tsx` — Layout, views (Overview, Query Log, Blocklists, Setup Checklist), and interactive controls.
- `dashboard/src/services/piholeApi.ts` — Typed Pi-hole v6 REST API client with Demo Mode fallback.
- `dashboard/src/data/mockData.ts` — Sample data and interactive checklist steps.
