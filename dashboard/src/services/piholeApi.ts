import type {
  BlocklistEntry,
  CustomRule,
  HourlyTrafficPoint,
  LiveDashboardSnapshot,
  QueryEntry,
  RankedItem,
  SummaryStats,
} from '../types';

const API_BASE = '/pihole-api';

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

function authHeaders(sid: string, withJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-FTL-SID': sid,
    sid,
  };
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

export async function authenticatePihole(password: string): Promise<string> {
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

  return data.session.sid;
}

export async function logoutPihole(sid: string): Promise<void> {
  try {
    await fetch(`${API_BASE}/auth`, {
      method: 'DELETE',
      headers: authHeaders(sid),
    });
  } catch {
    // Ignore network errors on logout
  }
}

export async function fetchLiveSummary(sid: string): Promise<SummaryStats> {
  const headers = authHeaders(sid);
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

export async function fetchLiveHistory(sid: string): Promise<HourlyTrafficPoint[]> {
  const res = await apiFetch('/history', { headers: authHeaders(sid) });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeHistoryResponse;
  return aggregateHistoryInto2HourBuckets(data.history ?? []);
}

export async function fetchLiveTopBlocked(
  sid: string,
  count = 5
): Promise<RankedItem[]> {
  const res = await apiFetch(`/stats/top_domains?blocked=true&count=${count}`, {
    headers: authHeaders(sid),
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
  sid: string,
  count = 5
): Promise<RankedItem[]> {
  const res = await apiFetch(`/stats/top_clients?count=${count}`, {
    headers: authHeaders(sid),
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

export async function fetchLiveQueries(
  sid: string,
  length = 50
): Promise<QueryEntry[]> {
  const res = await apiFetch(`/queries?length=${length}`, {
    headers: authHeaders(sid),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as PiholeQueriesResponse;

  return (data.queries ?? []).map((q, idx) => {
    let clientLabel = 'Unknown';
    if (typeof q.client === 'string') {
      clientLabel = q.client;
    } else if (q.client) {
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
      type: q.type || 'A',
      status: normalizeQueryStatus(q.status),
      replyMs,
    };
  });
}

export async function fetchLiveDomains(sid: string): Promise<CustomRule[]> {
  const res = await apiFetch('/domains', { headers: authHeaders(sid) });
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
  sid: string,
  type: 'allow' | 'deny',
  domain: string,
  comment?: string
): Promise<void> {
  const res = await apiFetch(`/domains/${type}/exact`, {
    method: 'POST',
    headers: authHeaders(sid, true),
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
  sid: string,
  type: 'allow' | 'deny',
  domain: string,
  kind: 'exact' | 'regex' = 'exact'
): Promise<void> {
  const encoded = encodeURIComponent(domain);
  const res = await apiFetch(`/domains/${type}/${kind}/${encoded}`, {
    method: 'DELETE',
    headers: authHeaders(sid),
  });

  if (!res.ok) {
    throw new Error(`Failed to delete rule for ${domain} (HTTP ${res.status})`);
  }
}

export async function fetchLiveLists(sid: string): Promise<BlocklistEntry[]> {
  const res = await apiFetch('/lists', { headers: authHeaders(sid) });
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
  sid: string,
  address: string,
  comment?: string,
  type: 'block' | 'allow' = 'block'
): Promise<void> {
  const res = await apiFetch('/lists', {
    method: 'POST',
    headers: authHeaders(sid, true),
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
  sid: string,
  address: string,
  enabled: boolean,
  type: 'block' | 'allow' = 'block'
): Promise<void> {
  const encoded = encodeURIComponent(address);
  const res = await apiFetch(`/lists/${encoded}?type=${type}`, {
    method: 'PUT',
    headers: authHeaders(sid, true),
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

export async function triggerLiveGravity(sid: string): Promise<string> {
  const res = await apiFetch('/action/gravity', {
    method: 'POST',
    headers: authHeaders(sid),
  });

  if (!res.ok) {
    throw new Error(`Gravity update failed (HTTP ${res.status})`);
  }

  return await res.text();
}

export async function setLiveBlocking(
  sid: string,
  enabled: boolean,
  timerSeconds: number | null = null
): Promise<void> {
  const res = await apiFetch('/dns/blocking', {
    method: 'POST',
    headers: authHeaders(sid, true),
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
  sid: string
): Promise<LiveDashboardSnapshot> {
  const [stats, history, topBlocked, topClients, queries, rules, blocklists] =
    await Promise.all([
      fetchLiveSummary(sid),
      fetchLiveHistory(sid),
      fetchLiveTopBlocked(sid, 5),
      fetchLiveTopClients(sid, 5),
      fetchLiveQueries(sid, 50),
      fetchLiveDomains(sid),
      fetchLiveLists(sid),
    ]);

  return {
    stats,
    history,
    topBlocked,
    topClients,
    queries,
    rules,
    blocklists,
  };
}
