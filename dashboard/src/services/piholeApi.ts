import type { SummaryStats } from '../types';

const API_BASE = '/pihole-api';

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
  blocking?: 'enabled' | 'disabled';
  timer?: number | null;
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

export async function fetchLiveSummary(sid: string): Promise<SummaryStats> {
  const headers = { sid };
  const [summaryRes, blockingRes] = await Promise.all([
    fetch(`${API_BASE}/stats/summary`, { headers }),
    fetch(`${API_BASE}/dns/blocking`, { headers }),
  ]);

  if (!summaryRes.ok || !blockingRes.ok) {
    throw new Error('Could not fetch live stats from Pi-hole v6 API');
  }

  const summary = (await summaryRes.json()) as PiholeSummaryResponse;
  const blocking = (await blockingRes.json()) as PiholeBlockingResponse;

  return {
    totalQueries: summary.queries?.total ?? 0,
    queriesBlocked: summary.queries?.blocked ?? 0,
    percentBlocked: Number((summary.queries?.percent_blocked ?? 0).toFixed(1)),
    activeClients: summary.clients?.active ?? 0,
    domainsOnBlocklist: summary.gravity?.domains_being_blocked ?? 0,
    blockingEnabled: blocking.blocking !== 'disabled',
    pauseRemainingSeconds: blocking.timer ?? null,
  };
}

export async function setLiveBlocking(
  sid: string,
  enabled: boolean,
  timerSeconds: number | null = null
): Promise<void> {
  const res = await fetch(`${API_BASE}/dns/blocking`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      sid,
    },
    body: JSON.stringify({
      blocking: enabled,
      timer: enabled ? null : timerSeconds,
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to update blocking status (HTTP ${res.status})`);
  }
}
