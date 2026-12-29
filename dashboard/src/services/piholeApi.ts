import type {
  BlocklistEntry,
  CustomRule,
  HourlyTrafficPoint,
  LiveDashboardSnapshot,
  LocalDnsRecord,
  PiholeSession,
  QueryEntry,
  QueryFilterParams,
  QueryLogResult,
  QueryTypeStat,
  RankedItem,
  SummaryStats,
  SystemTelemetry,
  UpstreamStat,
} from '../types';

const API_BASE = '/pihole-api';

type AuthInput = string | PiholeSession;

export class PiholeAuthError extends Error {
  constructor(message = 'Pi-hole session expired. Please reconnect.') {
    super(message);
    this.name = 'PiholeAuthError';
  }
}

interface PiholeAuthResponse {
  session?: {
    valid: boolean;
    sid?: string;
    csrf?: string;
    message?: string;
  };
}

interface PiholeSummaryResponse {
  queries?: {
    total?: number;
    blocked?: number;
    percent_blocked?: number;
  };
  clients?: {
    active?: number;
  };
  gravity?: {
    domains_being_blocked?: number;
  };
}

interface PiholeBlockingResponse {
  blocking?: 'enabled' | 'disabled' | boolean;
  timer?: number | null;
}

interface PiholeSystemResponse {
  system?: {
    uptime?: number;
    memory?: {
      ram?: { '%used'?: number; used?: number; total?: number };
      used?: number;
      total?: number;
    };
    cpu?: {
      '%cpu'?: number;
      load?: { raw?: number[]; percent?: number[] };
    };
  };
  uptime?: number;
  load?: number[];
  memory?: {
    used?: number;
    total?: number;
    ram?: { '%used'?: number; used?: number; total?: number };
  };
}

interface PiholeSensorsResponse {
  cpu_temperature?: number;
  sensors?: {
    cpu_temp?: number | null;
    list?: Array<{
      name?: string;
      temps?: Array<{ value?: number }>;
      temperature?: number;
    }>;
  } | Array<{ name?: string; temperature?: number }>;
}

interface PiholeVersionResponse {
  version?: {
    core?: { local?: { version?: string } };
    ftl?: { local?: { version?: string } };
    web?: { local?: { version?: string } };
  };
}

interface PiholeUpstreamsResponse {
  upstreams?: Array<{
    ip?: string;
    name?: string;
    port?: number;
    count?: number;
    queries?: number;
    statistics?: { response?: number };
    responsetime?: number;
  }>;
}

interface PiholeQueryTypesResponse {
  types?: Record<string, number>;
  query_types?: Record<string, number>;
}

interface PiholeConfigHostsResponse {
  config?: {
    dns?: {
      hosts?: string[];
    };
  };
  hosts?: string[];
}

interface PiholeHistoryEntry {
  timestamp: number;
  total?: number;
  cached?: number;
  blocked?: number;
  forwarded?: number;
}

interface PiholeHistoryResponse {
  history?: PiholeHistoryEntry[];
}

interface PiholeQueryItem {
  id?: number | string;
  time?: number;
  timestamp?: number;
  type?: string;
  domain?: string;
  client?: string | { ip?: string; name?: string | null };
  status?: string | number;
  reply?: { time?: number } | number;
  reply_time?: number;
}

interface PiholeQueriesResponse {
  queries?: PiholeQueryItem[];
  recordsTotal?: number;
  recordsFiltered?: number;
  cursor?: number | null;
}

interface PiholeTopDomainsResponse {
  domains?: Array<{ domain: string; count: number }>;
  top_ads?: Record<string, number>;
  top_domains?: Record<string, number>;
}

interface PiholeTopClientsResponse {
  clients?: Array<{ ip?: string; name?: string | null; count: number }>;
  top_clients?: Record<string, number>;
}

interface PiholeDomainItem {
  id?: number;
  domain: string;
  type: 'allow' | 'deny';
  kind?: 'exact' | 'regex';
  comment?: string | null;
  date_added?: number;
  enabled?: boolean;
}

interface PiholeDomainsResponse {
  domains?: PiholeDomainItem[];
}

interface PiholeListItem {
  id?: number;
  address: string;
  type?: 'block' | 'allow';
  comment?: string | null;
  enabled?: boolean;
  number?: number;
}

interface PiholeListsResponse {
  lists?: PiholeListItem[];
}

function authHeaders(auth: AuthInput, withJson = false): Record<string, string> {
  const sid = typeof auth === 'string' ? auth : auth.sid;
  const csrf = typeof auth === 'string' ? undefined : auth.csrf;
  const headers: Record<string, string> = {
    'X-FTL-SID': sid,
    sid,
  };
  if (csrf) {
    headers['X-FTL-CSRF'] = csrf;
  }
  if (withJson) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function apiFetch(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (res.status === 401) {
    throw new PiholeAuthError();
  }
  return res;
}

function formatUnixTime(unixSeconds?: number): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) {
    return new Date().toTimeString().slice(0, 8);
  }
  const date = new Date(unixSeconds * 1000);
  return date.toTimeString().slice(0, 8);
}

function formatUnixDate(unixSeconds?: number): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) {
    return new Date().toISOString().slice(0, 10);
  }
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

export function normalizeQueryStatus(
  status?: string | number
): 'blocked' | 'allowed' | 'cached' {
  if (typeof status === 'string') {
    const upper = status.toUpperCase();
    if (
      upper.includes('GRAVITY') ||
      upper.includes('DENY') ||
      upper.includes('BLACKLIST') ||
      upper.includes('BLOCKED') ||
      upper.includes('REGEX')
    ) {
      return 'blocked';
    }
    if (upper.includes('CACHE')) {
      return 'cached';
    }
    return 'allowed';
  }

  // Legacy numeric FTL status fallback
  if (typeof status === 'number') {
    const blockedCodes = new Set([1, 4, 5, 6, 7, 8, 9, 10, 11, 15, 16]);
    if (blockedCodes.has(status)) return 'blocked';
    if (status === 3 || status === 14) return 'cached';
  }

  return 'allowed';
}

export function aggregateHistoryInto2HourBuckets(
  entries: PiholeHistoryEntry[]
): HourlyTrafficPoint[] {
  if (!entries.length) return [];

  const buckets = new Map<string, { allowed: number; blocked: number; order: number }>();

  for (const entry of entries) {
    const date = new Date(entry.timestamp * 1000);
    const twoHourSlot = Math.floor(date.getHours() / 2) * 2;
    const label = `${twoHourSlot.toString().padStart(2, '0')}:00`;
    const blocked = entry.blocked ?? 0;
    const total = entry.total ?? (entry.cached ?? 0) + (entry.forwarded ?? 0) + blocked;
    const allowed = Math.max(0, total - blocked);

    const existing = buckets.get(label);
    if (existing) {
      existing.allowed += allowed;
      existing.blocked += blocked;
    } else {
      buckets.set(label, { allowed, blocked, order: entry.timestamp });
    }
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .slice(-12)
    .map(([hour, counts]) => ({
      hour,
      allowed: counts.allowed,
      blocked: counts.blocked,
    }));
}

function deriveListName(address: string, comment?: string | null): string {
  if (comment && comment.trim().length > 0) {
    return comment.trim();
  }
  try {
    const url = new URL(address);
    const segments = url.pathname.split('/').filter(Boolean);
    const tail = segments[segments.length - 1] || url.hostname;
    return `${url.hostname} / ${tail}`;
  } catch {
    return address;
  }
}

export function parseLocalDnsHostEntry(raw: string, index: number): LocalDnsRecord | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/);
  if (parts.length < 2) return null;
  const [ip, domain] = parts;
  return {
    id: `${ip}-${domain}-${index}`,
    ip,
    domain,
  };
}

export async function authenticatePiholeSession(password: string): Promise<PiholeSession> {
  const res = await fetch(`${API_BASE}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });

  if (!res.ok) {
    throw new Error(`Pi-hole auth failed (HTTP ${res.status})`);
  }

  const data = (await res.json()) as PiholeAuthResponse;
  if (!data.session?.valid || !data.session.sid) {
    throw new Error(data.session?.message || 'Invalid Pi-hole password');
  }

  return {
    sid: data.session.sid,
    csrf: data.session.csrf,
  };
}

export async function authenticatePihole(password: string): Promise<string> {
  const session = await authenticatePiholeSession(password);
  return session.sid;
}

export async function logoutPihole(auth: AuthInput): Promise<void> {
  try {
    await fetch(`${API_BASE}/auth`, {
      method: 'DELETE',
      headers: authHeaders(auth),
    });
  } catch {
    // Ignore network errors on logout
  }
}

export async function fetchLiveSummary(auth: AuthInput): Promise<SummaryStats> {
  const headers = authHeaders(auth);
  const [summaryRes, blockingRes] = await Promise.all([
    apiFetch('/stats/summary', { headers }),
    apiFetch('/dns/blocking', { headers }),
  ]);

  if (!summaryRes.ok || !blockingRes.ok) {
    throw new Error('Could not fetch live stats from Pi-hole v6 API');
  }

  const summary = (await summaryRes.json()) as PiholeSummaryResponse;
  const blocking = (await blockingRes.json()) as PiholeBlockingResponse;
  const blockingEnabled =
    typeof blocking.blocking === 'boolean'
      ? blocking.blocking
      : blocking.blocking !== 'disabled';

  return {
    totalQueries: summary.queries?.total ?? 0,
    queriesBlocked: summary.queries?.blocked ?? 0,
    percentBlocked: Number((summary.queries?.percent_blocked ?? 0).toFixed(1)),
    activeClients: summary.clients?.active ?? 0,
    domainsOnBlocklist: summary.gravity?.domains_being_blocked ?? 0,
    blockingEnabled,
    pauseRemainingSeconds: blocking.timer ?? null,
  };
}

export async function fetchLiveTelemetry(auth: AuthInput): Promise<SystemTelemetry> {
  const headers = authHeaders(auth);
  const [sysRes, sensorsRes, versionRes] = await Promise.all([
    apiFetch('/info/system', { headers }).catch(() => null),
    apiFetch('/info/sensors', { headers }).catch(() => null),
    apiFetch('/info/version', { headers }).catch(() => null),
  ]);

  let uptimeSeconds = 0;
  let cpuPercent: number | null = null;
  let memoryPercent: number | null = null;
  let loadAvg: number[] = [];

  if (sysRes?.ok) {
    const sys = (await sysRes.json()) as PiholeSystemResponse;
    uptimeSeconds = sys.system?.uptime ?? sys.uptime ?? 0;

    const rawLoad = sys.system?.cpu?.load?.raw ?? sys.load ?? [];
    loadAvg = rawLoad.slice(0, 3).map((v) => Number(v.toFixed(2)));

    if (typeof sys.system?.cpu?.['%cpu'] === 'number') {
      cpuPercent = Number(sys.system.cpu['%cpu'].toFixed(1));
    } else if (typeof sys.system?.cpu?.load?.percent?.[0] === 'number') {
      cpuPercent = Number(sys.system.cpu.load.percent[0].toFixed(1));
    }

    const ram = sys.system?.memory?.ram ?? sys.memory?.ram ?? sys.memory;
    if (ram && '%used' in ram && typeof ram['%used'] === 'number') {
      memoryPercent = Number(ram['%used'].toFixed(1));
    } else if (
      ram &&
      typeof ram.used === 'number' &&
      typeof ram.total === 'number' &&
      ram.total > 0
    ) {
      memoryPercent = Number(((ram.used / ram.total) * 100).toFixed(1));
    }
  }

  let cpuTempC: number | null = null;
  if (sensorsRes?.ok) {
    const sensors = (await sensorsRes.json()) as PiholeSensorsResponse;
    if (typeof sensors.cpu_temperature === 'number') {
      cpuTempC = Number(sensors.cpu_temperature.toFixed(1));
    } else if (
      sensors.sensors &&
      !Array.isArray(sensors.sensors) &&
      typeof sensors.sensors.cpu_temp === 'number'
    ) {
      cpuTempC = Number(sensors.sensors.cpu_temp.toFixed(1));
    } else if (Array.isArray(sensors.sensors) && typeof sensors.sensors[0]?.temperature === 'number') {
      cpuTempC = Number(sensors.sensors[0].temperature.toFixed(1));
    } else if (
      sensors.sensors &&
      !Array.isArray(sensors.sensors) &&
      typeof sensors.sensors.list?.[0]?.temps?.[0]?.value === 'number'
    ) {
      cpuTempC = Number(sensors.sensors.list[0].temps[0].value.toFixed(1));
    }
  }

  let piholeVersion: string | undefined;
  let ftlVersion: string | undefined;
  let webVersion: string | undefined;

  if (versionRes?.ok) {
    const ver = (await versionRes.json()) as PiholeVersionResponse;
    piholeVersion = ver.version?.core?.local?.version;
    ftlVersion = ver.version?.ftl?.local?.version;
    webVersion = ver.version?.web?.local?.version;
  }

  return {
    uptimeSeconds,
    cpuPercent,
    memoryPercent,
    cpuTempC,
    loadAvg,
    piholeVersion,
    ftlVersion,
    webVersion,
  };
}

export async function fetchLiveUpstreams(auth: AuthInput): Promise<UpstreamStat[]> {
  const res = await apiFetch('/stats/upstreams', { headers: authHeaders(auth) });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeUpstreamsResponse;
  const rows = data.upstreams ?? [];
  const total = rows.reduce((sum, item) => sum + (item.count ?? item.queries ?? 0), 0);

  return rows
    .map((item, idx) => {
      const count = item.count ?? item.queries ?? 0;
      const rawResponse = item.statistics?.response ?? item.responsetime;
      const responseMs =
        typeof rawResponse === 'number' && Number.isFinite(rawResponse)
          ? Number((rawResponse < 2 ? rawResponse * 1000 : rawResponse).toFixed(1))
          : null;
      const ipWithPort =
        item.ip && item.port && item.port > 0 && !item.ip.includes('#')
          ? `${item.ip}#${item.port}`
          : item.ip || 'local';

      return {
        id: `${ipWithPort}-${idx}`,
        name: item.name?.trim() || ipWithPort,
        ip: ipWithPort,
        count,
        percent: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
        responseMs,
      };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
}

export async function fetchLiveQueryTypes(auth: AuthInput): Promise<QueryTypeStat[]> {
  const res = await apiFetch('/stats/query_types', { headers: authHeaders(auth) });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeQueryTypesResponse;
  const raw = data.types ?? data.query_types ?? {};
  const entries = Object.entries(raw).filter(([, count]) => count > 0);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);

  return entries
    .map(([type, count]) => ({
      type,
      count,
      percent: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
}

export async function fetchLiveHistory(auth: AuthInput): Promise<HourlyTrafficPoint[]> {
  const res = await apiFetch('/history', { headers: authHeaders(auth) });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeHistoryResponse;
  return aggregateHistoryInto2HourBuckets(data.history ?? []);
}

export async function fetchLiveTopBlocked(
  auth: AuthInput,
  count = 5
): Promise<RankedItem[]> {
  const res = await apiFetch(`/stats/top_domains?blocked=true&count=${count}`, {
    headers: authHeaders(auth),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeTopDomainsResponse;

  if (Array.isArray(data.domains)) {
    return data.domains.slice(0, count).map((item) => ({
      name: item.domain,
      count: item.count,
    }));
  }

  const mapObj = data.top_ads ?? data.top_domains ?? {};
  return Object.entries(mapObj)
    .slice(0, count)
    .map(([name, itemCount]) => ({ name, count: itemCount }));
}

export async function fetchLiveTopClients(
  auth: AuthInput,
  count = 5
): Promise<RankedItem[]> {
  const res = await apiFetch(`/stats/top_clients?count=${count}`, {
    headers: authHeaders(auth),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeTopClientsResponse;

  if (Array.isArray(data.clients)) {
    return data.clients.slice(0, count).map((item) => ({
      name: item.name && item.name.trim() ? item.name : item.ip || 'Unknown',
      sublabel: item.name && item.ip ? item.ip : undefined,
      count: item.count,
    }));
  }

  const mapObj = data.top_clients ?? {};
  return Object.entries(mapObj)
    .slice(0, count)
    .map(([name, itemCount]) => ({ name, count: itemCount }));
}

function mapQueryItem(q: PiholeQueryItem, idx: number): QueryEntry {
  let clientLabel = 'Unknown';
  let clientIp: string | undefined;
  if (typeof q.client === 'string') {
    clientLabel = q.client;
    clientIp = q.client;
  } else if (q.client) {
    clientIp = q.client.ip;
    clientLabel =
      q.client.name && q.client.ip
        ? `${q.client.name} (${q.client.ip})`
        : q.client.name || q.client.ip || 'Unknown';
  }

  const rawReply =
    typeof q.reply === 'object' && q.reply !== null
      ? q.reply.time
      : typeof q.reply === 'number'
        ? q.reply
        : q.reply_time;
  const replyMs =
    typeof rawReply === 'number' && Number.isFinite(rawReply)
      ? Number((rawReply < 1 ? rawReply * 1000 : rawReply).toFixed(1))
      : 0;

  return {
    id: String(q.id ?? `${q.time ?? q.timestamp ?? idx}-${q.domain ?? idx}`),
    timestamp: formatUnixTime(q.time ?? q.timestamp),
    domain: q.domain || '(unknown)',
    client: clientLabel,
    clientIp,
    type: q.type || 'A',
    status: normalizeQueryStatus(q.status),
    replyMs,
  };
}

export async function fetchLiveQueriesFiltered(
  auth: AuthInput,
  params: QueryFilterParams = {}
): Promise<QueryLogResult> {
  const qs = new URLSearchParams();
  qs.set('length', String(params.length ?? 50));
  if (params.domain?.trim()) qs.set('domain', params.domain.trim());
  if (params.client?.trim()) qs.set('client', params.client.trim());
  if (typeof params.cursor === 'number') qs.set('cursor', String(params.cursor));

  const res = await apiFetch(`/queries?${qs.toString()}`, {
    headers: authHeaders(auth),
  });
  if (!res.ok) {
    return { queries: [], totalRecords: 0, nextCursor: null };
  }

  const data = (await res.json()) as PiholeQueriesResponse;
  const mapped = (data.queries ?? []).map(mapQueryItem);
  return {
    queries: mapped,
    totalRecords: data.recordsFiltered ?? data.recordsTotal ?? mapped.length,
    nextCursor: typeof data.cursor === 'number' ? data.cursor : null,
  };
}

export async function fetchLiveQueries(
  auth: AuthInput,
  length = 50
): Promise<QueryEntry[]> {
  const result = await fetchLiveQueriesFiltered(auth, { length });
  return result.queries;
}

export async function fetchLiveDomains(auth: AuthInput): Promise<CustomRule[]> {
  const res = await apiFetch('/domains', { headers: authHeaders(auth) });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeDomainsResponse;

  return (data.domains ?? []).map((d) => ({
    id: String(d.id ?? `${d.type}-${d.kind ?? 'exact'}-${d.domain}`),
    domain: d.domain,
    type: d.type === 'allow' ? 'allow' : 'deny',
    kind: d.kind === 'regex' ? 'regex' : 'exact',
    note: d.comment?.trim() || (d.type === 'allow' ? 'Pi-hole allowlist' : 'Pi-hole denylist'),
    createdAt: formatUnixDate(d.date_added),
  }));
}

export async function addLiveDomainRule(
  auth: AuthInput,
  type: 'allow' | 'deny',
  domain: string,
  comment?: string
): Promise<void> {
  const res = await apiFetch(`/domains/${type}/exact`, {
    method: 'POST',
    headers: authHeaders(auth, true),
    body: JSON.stringify({
      domain,
      comment: comment?.trim() || undefined,
      groups: [0],
      enabled: true,
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to add ${type} rule for ${domain} (HTTP ${res.status})`);
  }
}

export async function deleteLiveDomainRule(
  auth: AuthInput,
  type: 'allow' | 'deny',
  domain: string,
  kind: 'exact' | 'regex' = 'exact'
): Promise<void> {
  const encoded = encodeURIComponent(domain);
  const res = await apiFetch(`/domains/${type}/${kind}/${encoded}`, {
    method: 'DELETE',
    headers: authHeaders(auth),
  });

  if (!res.ok) {
    throw new Error(`Failed to delete rule for ${domain} (HTTP ${res.status})`);
  }
}

export async function fetchLiveLists(auth: AuthInput): Promise<BlocklistEntry[]> {
  const res = await apiFetch('/lists', { headers: authHeaders(auth) });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeListsResponse;

  return (data.lists ?? []).map((item) => ({
    id: String(item.id ?? item.address),
    name: deriveListName(item.address, item.comment),
    url: item.address,
    category: item.type === 'allow' ? 'Allowlist' : 'Pi-hole Blocklist',
    domains: item.number ?? 0,
    enabled: item.enabled !== false,
    listType: item.type === 'allow' ? 'allow' : 'block',
    isLive: true,
  }));
}

export async function addLiveList(
  auth: AuthInput,
  address: string,
  comment?: string,
  type: 'block' | 'allow' = 'block'
): Promise<void> {
  const res = await apiFetch('/lists', {
    method: 'POST',
    headers: authHeaders(auth, true),
    body: JSON.stringify({
      address,
      type,
      comment: comment?.trim() || undefined,
      enabled: true,
      groups: [0],
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to add list (HTTP ${res.status})`);
  }
}

export async function toggleLiveList(
  auth: AuthInput,
  address: string,
  enabled: boolean,
  type: 'block' | 'allow' = 'block'
): Promise<void> {
  const encoded = encodeURIComponent(address);
  const res = await apiFetch(`/lists/${encoded}?type=${type}`, {
    method: 'PUT',
    headers: authHeaders(auth, true),
    body: JSON.stringify({
      enabled,
      type,
      groups: [0],
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to update list status (HTTP ${res.status})`);
  }
}

export async function triggerLiveGravity(auth: AuthInput): Promise<string> {
  const res = await apiFetch('/action/gravity', {
    method: 'POST',
    headers: authHeaders(auth),
  });

  if (!res.ok) {
    throw new Error(`Gravity update failed (HTTP ${res.status})`);
  }

  return await res.text();
}

export async function fetchLiveLocalDns(auth: AuthInput): Promise<LocalDnsRecord[]> {
  const res = await apiFetch('/config/dns/hosts', { headers: authHeaders(auth) });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeConfigHostsResponse;
  const entries = data.config?.dns?.hosts ?? data.hosts ?? [];
  return entries
    .map((entry, idx) => parseLocalDnsHostEntry(entry, idx))
    .filter((item): item is LocalDnsRecord => item !== null);
}

export async function addLiveLocalDns(
  auth: AuthInput,
  ip: string,
  domain: string
): Promise<void> {
  const encoded = encodeURIComponent(`${ip.trim()} ${domain.trim().toLowerCase()}`);
  const res = await apiFetch(`/config/dns/hosts/${encoded}`, {
    method: 'PUT',
    headers: authHeaders(auth),
  });

  if (!res.ok) {
    throw new Error(`Failed to add Local DNS record ${domain} (HTTP ${res.status})`);
  }
}

export async function deleteLiveLocalDns(
  auth: AuthInput,
  ip: string,
  domain: string
): Promise<void> {
  const encoded = encodeURIComponent(`${ip.trim()} ${domain.trim().toLowerCase()}`);
  const res = await apiFetch(`/config/dns/hosts/${encoded}`, {
    method: 'DELETE',
    headers: authHeaders(auth),
  });

  if (!res.ok) {
    throw new Error(`Failed to delete Local DNS record ${domain} (HTTP ${res.status})`);
  }
}

export async function downloadTeleporterBackup(
  auth: AuthInput
): Promise<{ blob: Blob; filename: string }> {
  const res = await apiFetch('/teleporter', {
    method: 'GET',
    headers: authHeaders(auth),
  });

  if (!res.ok) {
    throw new Error(`Teleporter backup failed (HTTP ${res.status})`);
  }

  const disposition = res.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = match?.[1] || `pihole-teleporter-${stamp}.zip`;
  const blob = await res.blob();

  return { blob, filename };
}

export async function setLiveBlocking(
  auth: AuthInput,
  enabled: boolean,
  timerSeconds: number | null = null
): Promise<void> {
  const res = await apiFetch('/dns/blocking', {
    method: 'POST',
    headers: authHeaders(auth, true),
    body: JSON.stringify({
      blocking: enabled,
      timer: enabled ? null : timerSeconds,
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to update blocking status (HTTP ${res.status})`);
  }
}

export async function fetchLiveSnapshot(
  auth: AuthInput,
  queryParams: QueryFilterParams = {}
): Promise<LiveDashboardSnapshot> {
  const [
    stats,
    telemetry,
    upstreams,
    queryTypes,
    history,
    topBlocked,
    topClients,
    queryResult,
    rules,
    blocklists,
    localDns,
  ] = await Promise.all([
    fetchLiveSummary(auth),
    fetchLiveTelemetry(auth),
    fetchLiveUpstreams(auth),
    fetchLiveQueryTypes(auth),
    fetchLiveHistory(auth),
    fetchLiveTopBlocked(auth, 5),
    fetchLiveTopClients(auth, 5),
    fetchLiveQueriesFiltered(auth, queryParams),
    fetchLiveDomains(auth),
    fetchLiveLists(auth),
    fetchLiveLocalDns(auth),
  ]);

  return {
    stats,
    telemetry,
    upstreams,
    queryTypes,
    history,
    topBlocked,
    topClients,
    queries: queryResult.queries,
    totalQueriesAvailable: queryResult.totalRecords,
    nextQueryCursor: queryResult.nextCursor,
    rules,
    blocklists,
    localDns,
  };
}
