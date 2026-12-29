import type {
  BlocklistEntry,
  CustomRule,
  HourlyTrafficPoint,
  LocalDnsRecord,
  QueryEntry,
  QueryTypeStat,
  RankedItem,
  SetupStep,
  SummaryStats,
  SystemTelemetry,
  UpstreamStat,
} from '../types';

export const INITIAL_STATS: SummaryStats = {
  totalQueries: 38420,
  queriesBlocked: 10912,
  percentBlocked: 28.4,
  activeClients: 14,
  domainsOnBlocklist: 164820,
  blockingEnabled: true,
  pauseRemainingSeconds: null,
};

export const INITIAL_TELEMETRY: SystemTelemetry = {
  uptimeSeconds: 1246800,
  cpuPercent: 7.4,
  memoryPercent: 21.8,
  cpuTempC: 44.2,
  loadAvg: [0.18, 0.14, 0.11],
  piholeVersion: 'v6.0.6',
  ftlVersion: 'v6.1',
  webVersion: 'v6.1',
};

export const INITIAL_UPSTREAMS: UpstreamStat[] = [
  {
    id: 'up-1',
    name: 'cache (local FTL)',
    ip: 'cache',
    count: 13840,
    percent: 36.0,
    responseMs: 0.3,
  },
  {
    id: 'up-2',
    name: 'blocklist (gravity)',
    ip: 'blocklist',
    count: 10912,
    percent: 28.4,
    responseMs: 0.4,
  },
  {
    id: 'up-3',
    name: 'one.one.one.one',
    ip: '1.1.1.1#53',
    count: 9120,
    percent: 23.7,
    responseMs: 11.4,
  },
  {
    id: 'up-4',
    name: 'unbound (recursive)',
    ip: '172.28.0.10#53',
    count: 4548,
    percent: 11.9,
    responseMs: 18.2,
  },
];

export const INITIAL_QUERY_TYPES: QueryTypeStat[] = [
  { type: 'A', count: 20750, percent: 54.0 },
  { type: 'HTTPS', count: 9605, percent: 25.0 },
  { type: 'AAAA', count: 6530, percent: 17.0 },
  { type: 'PTR', count: 960, percent: 2.5 },
  { type: 'SRV', count: 575, percent: 1.5 },
];

export const INITIAL_LOCAL_DNS: LocalDnsRecord[] = [
  { id: 'dns-1', ip: '192.168.1.50', domain: 'pihole.lan' },
  { id: 'dns-2', ip: '192.168.1.1', domain: 'router.lan' },
  { id: 'dns-3', ip: '192.168.1.18', domain: 'nas.lan' },
];

export const HOURLY_TRAFFIC: HourlyTrafficPoint[] = [
  { hour: '00:00', allowed: 620, blocked: 210 },
  { hour: '02:00', allowed: 480, blocked: 175 },
  { hour: '04:00', allowed: 410, blocked: 160 },
  { hour: '06:00', allowed: 790, blocked: 290 },
  { hour: '08:00', allowed: 1640, blocked: 580 },
  { hour: '10:00', allowed: 2210, blocked: 860 },
  { hour: '12:00', allowed: 2540, blocked: 990 },
  { hour: '14:00', allowed: 2390, blocked: 910 },
  { hour: '16:00', allowed: 2780, blocked: 1120 },
  { hour: '18:00', allowed: 3420, blocked: 1380 },
  { hour: '20:00', allowed: 3890, blocked: 1590 },
  { hour: '22:00', allowed: 2910, blocked: 1140 },
];

export const INITIAL_QUERIES: QueryEntry[] = [
  {
    id: 'q1',
    timestamp: '09:28:14',
    domain: 'pagead2.googlesyndication.com',
    client: 'MacBook-Pro.lan (192.168.1.24)',
    clientIp: '192.168.1.24',
    type: 'HTTPS',
    status: 'blocked',
    replyMs: 0.4,
  },
  {
    id: 'q2',
    timestamp: '09:28:11',
    domain: 'api.github.com',
    client: 'MacBook-Pro.lan (192.168.1.24)',
    clientIp: '192.168.1.24',
    type: 'A',
    status: 'cached',
    replyMs: 0.3,
  },
  {
    id: 'q3',
    timestamp: '09:28:06',
    domain: 'metrics.icloud.com',
    client: 'iPhone-16.lan (192.168.1.31)',
    clientIp: '192.168.1.31',
    type: 'HTTPS',
    status: 'blocked',
    replyMs: 0.5,
  },
  {
    id: 'q4',
    timestamp: '09:27:59',
    domain: 'events.data.microsoft.com',
    client: 'LivingRoom-TV.lan (192.168.1.42)',
    clientIp: '192.168.1.42',
    type: 'A',
    status: 'blocked',
    replyMs: 0.4,
  },
  {
    id: 'q5',
    timestamp: '09:27:51',
    domain: 'cloudflare.com',
    client: 'MacBook-Pro.lan (192.168.1.24)',
    clientIp: '192.168.1.24',
    type: 'AAAA',
    status: 'allowed',
    replyMs: 11.2,
  },
  {
    id: 'q6',
    timestamp: '09:27:44',
    domain: 'doubleclick.net',
    client: 'iPad-Air.lan (192.168.1.38)',
    clientIp: '192.168.1.38',
    type: 'A',
    status: 'blocked',
    replyMs: 0.3,
  },
  {
    id: 'q7',
    timestamp: '09:27:32',
    domain: 'app-measurement.com',
    client: 'Pixel-Phone.lan (192.168.1.35)',
    clientIp: '192.168.1.35',
    type: 'HTTPS',
    status: 'blocked',
    replyMs: 0.4,
  },
  {
    id: 'q8',
    timestamp: '09:27:19',
    domain: 'registry.npmjs.org',
    client: 'MacBook-Pro.lan (192.168.1.24)',
    clientIp: '192.168.1.24',
    type: 'A',
    status: 'cached',
    replyMs: 0.2,
  },
];

export const TOP_BLOCKED_DOMAINS: RankedItem[] = [
  { name: 'pagead2.googlesyndication.com', sublabel: 'Google Ads', count: 2140 },
  { name: 'events.data.microsoft.com', sublabel: 'Telemetry', count: 1690 },
  { name: 'doubleclick.net', sublabel: 'Ad Network', count: 1412 },
  { name: 'app-measurement.com', sublabel: 'Mobile Analytics', count: 1185 },
  { name: 'graph.instagram.com', sublabel: 'Social Tracker', count: 842 },
];

export const TOP_CLIENTS: RankedItem[] = [
  { name: 'MacBook-Pro.lan', sublabel: '192.168.1.24', count: 11480 },
  { name: 'LivingRoom-TV.lan', sublabel: '192.168.1.42', count: 8920 },
  { name: 'iPhone-16.lan', sublabel: '192.168.1.31', count: 7610 },
  { name: 'Home-Server.lan', sublabel: '192.168.1.18', count: 5240 },
  { name: 'iPad-Air.lan', sublabel: '192.168.1.38', count: 3190 },
];

export const INITIAL_BLOCKLISTS: BlocklistEntry[] = [
  {
    id: 'bl-1',
    name: 'StevenBlack Unified Hosts',
    url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts',
    category: 'Default Balanced',
    domains: 132400,
    enabled: true,
  },
  {
    id: 'bl-2',
    name: 'HaGeZi Multi Light',
    url: 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/light.txt',
    category: 'Ads & Trackers',
    domains: 86200,
    enabled: true,
  },
  {
    id: 'bl-3',
    name: 'OISD Small',
    url: 'https://small.oisd.nl',
    category: 'Low False-Positive',
    domains: 52900,
    enabled: false,
  },
  {
    id: 'bl-4',
    name: 'Smart TV & IoT Telemetry',
    url: 'https://v.firebog.net/hosts/Easyprivacy.txt',
    category: 'Privacy',
    domains: 41300,
    enabled: false,
  },
];

export const INITIAL_RULES: CustomRule[] = [
  {
    id: 'r1',
    domain: 's.youtube.com',
    type: 'allow',
    note: 'Preserves YouTube watch history',
    createdAt: '2026-12-29',
  },
  {
    id: 'r2',
    domain: 'telemetry.smarttv.example',
    type: 'deny',
    note: 'Block living room TV telemetry pings',
    createdAt: '2026-12-29',
  },
];

export const SETUP_STEPS: SetupStep[] = [
  {
    id: 'step-1',
    phase: 'Phase 1',
    title: 'Reserve Static IP for Pi 4 in Router',
    description:
      'Lock your Raspberry Pi 4 MAC address to a fixed IP (e.g. 192.168.1.50) in your router DHCP Reservation table.',
  },
  {
    id: 'step-2',
    phase: 'Phase 2',
    title: 'Clone Repo & Free Port 53 on Ubuntu',
    description:
      'Disables Ubuntu systemd-resolved stub listener (127.0.0.53:53), installs Docker if missing, and configures UFW.',
    command:
      'git clone https://github.com/Prabesh789/pi-hole-ad-blocker.git && cd pi-hole-ad-blocker && chmod +x scripts/prepare-ubuntu.sh && sudo ./scripts/prepare-ubuntu.sh',
  },
  {
    id: 'step-3',
    phase: 'Phase 3',
    title: 'Configure .env & Launch Docker Stack',
    description:
      'Set your timezone and strong Pi-hole v6 password, then build and launch Pi-hole + this Dashboard.',
    command: 'cp .env.example .env && nano .env && docker compose up -d --build',
  },
  {
    id: 'step-4',
    phase: 'Phase 4',
    title: 'Verify DNS Blocking From Your Mac',
    description:
      'Confirm clean domains resolve, doubleclick.net returns 0.0.0.0, and both web UIs respond.',
    command: 'chmod +x scripts/verify-dns.sh && ./scripts/verify-dns.sh <YOUR_PI_IP>',
  },
  {
    id: 'step-5',
    phase: 'Phase 5',
    title: 'Switch Router LAN/DHCP Primary DNS',
    description:
      'Point your router LAN/DHCP Primary DNS to your Pi 4 IP and leave Secondary DNS blank so devices never bypass Pi-hole.',
  },
  {
    id: 'step-6',
    phase: 'Phase 6',
    title: 'Apply Curated Blocklists & Baseline Backup',
    description:
      'Subscribe HaGeZi Multi Light + OISD Small, update Gravity, and archive your baseline config.',
    command: './scripts/apply-blocklists.sh && ./scripts/backup.sh',
  },
  {
    id: 'step-7',
    phase: 'Phase 7',
    title: 'Optional: Enable Local Recursive DNS (Unbound)',
    description:
      'Run your own ARM64 recursive DNS container at 172.28.0.10#53 so no third-party DNS provider sees your queries.',
    command: 'docker compose --profile unbound up -d',
  },
];
