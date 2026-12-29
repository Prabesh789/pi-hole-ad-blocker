# Router DNS Setup Guide

Once Pi-hole is running and verified on a single test device, configure your home router so every device on your Wi-Fi and Ethernet automatically uses Pi-hole.

## 1. Reserve a Static IP for the Raspberry Pi 4
1. Open your router admin page (typically `http://192.168.1.1` or `http://192.168.0.1`).
2. Find **DHCP Reservation**, **Address Reservation**, or **Static Leases** (usually under *LAN* or *Advanced → Network*).
3. Select your Raspberry Pi 4 (`ubuntu` / `pihole`) and lock its current IP address (e.g., `192.168.1.50`).

## 2. Point Router DNS to Pi-hole
Look for **LAN / DHCP Settings** first (preferred over WAN DNS because Pi-hole will see individual device IPs instead of grouping everything under the router).

- **Primary DNS Server:** `<YOUR_PI_IP>` (e.g., `192.168.1.50`)
- **Secondary DNS Server:** Leave **blank**, or enter `<YOUR_PI_IP>` again.

> **Important:** Never put `8.8.8.8`, `1.1.1.1`, or your ISP's DNS as the Secondary DNS. Operating systems do not treat secondary DNS strictly as failover—they will randomly send queries there and leak ads.

## 3. Refresh Client Devices
Devices keep their old DNS lease until it expires. Force an immediate refresh by either:
- Toggling Wi-Fi off and back on (phones/laptops), or
- Rebooting your router.

## 4. Handling IPv6 & Private DNS Pitfalls
- **IPv6 DNS Leaks:** If your ISP hands out IPv6 DNS servers, devices may bypass your IPv4 Pi-hole. Either configure your Pi's local IPv6 address (ULA) in your router's IPv6 DNS settings, or disable IPv6 DNS advertisement if your router doesn't allow custom IPv6 DNS.
- **Browser DNS-over-HTTPS (DoH):** Chrome, Firefox, and Edge sometimes enable "Secure DNS" by default, bypassing local DNS. Set Secure DNS to *Use current service provider* or *Off* on home Wi-Fi if ads still appear in one browser.
- **iOS / macOS Private Relay:** Apple iCloud Private Relay routes Safari traffic through Apple's relays rather than local DNS.
- **YouTube / Twitch / Instagram Ads:** Ads served from the exact same domain as video/feed content cannot be blocked by DNS alone; pair Pi-hole with uBlock Origin in desktop browsers for complete coverage.

## 5. Emergency Rollback
If anything goes wrong:
1. Temporarily set DNS on your laptop/phone to `1.1.1.1` so you stay online.
2. Revert the router's **LAN / DHCP DNS** back to **Automatic (ISP)**.
3. Check Pi-hole logs on the Pi 4:
   ```bash
   docker compose ps
   docker compose logs --tail=100 pihole
   ```
