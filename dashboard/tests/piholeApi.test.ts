import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  PiholeAuthError,
  addLiveDomainRule,
  addLiveLocalDns,
  aggregateHistoryInto2HourBuckets,
  authenticatePihole,
  authenticatePiholeSession,
  deleteLiveDomainRule,
  deleteLiveLocalDns,
  downloadTeleporterBackup,
  fetchLiveDomains,
  fetchLiveLists,
  fetchLiveLocalDns,
  fetchLiveQueries,
  fetchLiveQueriesFiltered,
  fetchLiveQueryTypes,
  fetchLiveSnapshot,
  fetchLiveSummary,
  fetchLiveTelemetry,
  fetchLiveTopBlocked,
  fetchLiveTopClients,
  fetchLiveUpstreams,
  normalizeQueryStatus,
  parseLocalDnsHostEntry,
  toggleLiveList,
  triggerLiveGravity,
} from '../src/services/piholeApi.ts';

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('normalizeQueryStatus', () => {
  it('maps Pi-hole v6 string statuses accurately', () => {
    assert.equal(normalizeQueryStatus('GRAVITY'), 'blocked');
    assert.equal(normalizeQueryStatus('DENYLIST'), 'blocked');
    assert.equal(normalizeQueryStatus('EXTERNAL_BLOCKED_NULL'), 'blocked');
    assert.equal(normalizeQueryStatus('REGEX'), 'blocked');
    assert.equal(normalizeQueryStatus('CACHE'), 'cached');
    assert.equal(normalizeQueryStatus('CACHE_STALE'), 'cached');
    assert.equal(normalizeQueryStatus('FORWARDED'), 'allowed');
  });

  it('maps legacy numeric FTL status codes', () => {
    assert.equal(normalizeQueryStatus(1), 'blocked');
    assert.equal(normalizeQueryStatus(3), 'cached');
    assert.equal(normalizeQueryStatus(2), 'allowed');
  });
});

describe('aggregateHistoryInto2HourBuckets', () => {
  it('aggregates 10-minute history entries into 2-hour buckets', () => {
    const base = new Date('2026-12-29T10:10:00Z').getTime() / 1000;
    const buckets = aggregateHistoryInto2HourBuckets([
      { timestamp: base, total: 100, blocked: 25 },
      { timestamp: base + 600, total: 50, blocked: 10 },
      { timestamp: base + 7200, total: 200, blocked: 60 },
    ]);

    assert.equal(buckets.length, 2);
    assert.equal(buckets[0].allowed, 115);
    assert.equal(buckets[0].blocked, 35);
    assert.equal(buckets[1].allowed, 140);
    assert.equal(buckets[1].blocked, 60);
  });
});

describe('parseLocalDnsHostEntry', () => {
  it('parses valid IP + domain entries and ignores malformed lines', () => {
    const parsed = parseLocalDnsHostEntry('192.168.1.50 pihole.lan', 0);
    assert.equal(parsed?.ip, '192.168.1.50');
    assert.equal(parsed?.domain, 'pihole.lan');
    assert.equal(parseLocalDnsHostEntry('invalid-only-one-token', 1), null);
  });
});

describe('Pi-hole v6 REST API client', () => {
  it('authenticates and returns session ID and CSRF token', async () => {
    globalThis.fetch = async (input, init) => {
      assert.equal(input, '/pihole-api/auth');
      assert.equal(init?.method, 'POST');
      return jsonResponse({
        session: { valid: true, sid: 'sid-abc-123', csrf: 'csrf-xyz' },
      });
    };

    const session = await authenticatePiholeSession('secret');
    assert.equal(session.sid, 'sid-abc-123');
    assert.equal(session.csrf, 'csrf-xyz');

    const sidOnly = await authenticatePihole('secret');
    assert.equal(sidOnly, 'sid-abc-123');
  });

  it('throws PiholeAuthError on HTTP 401 responses', async () => {
    globalThis.fetch = async () => new Response('Unauthorized', { status: 401 });

    await assert.rejects(
      () => fetchLiveSummary('expired-sid'),
      (err) => err instanceof PiholeAuthError
    );
  });

  it('parses full snapshot including telemetry, upstreams, query types, and local DNS', async () => {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/stats/summary')) {
        return jsonResponse({
          queries: { total: 1200, blocked: 360, percent_blocked: 30.04 },
          clients: { active: 8 },
          gravity: { domains_being_blocked: 150000 },
        });
      }
      if (url.endsWith('/dns/blocking')) {
        return jsonResponse({ blocking: 'enabled', timer: null });
      }
      if (url.endsWith('/info/system')) {
        return jsonResponse({
          system: {
            uptime: 90000,
            cpu: { '%cpu': 12.34, load: { raw: [0.22, 0.19, 0.15] } },
            memory: { ram: { '%used': 31.5 } },
          },
        });
      }
      if (url.endsWith('/info/sensors')) {
        return jsonResponse({ sensors: { cpu_temp: 46.8 } });
      }
      if (url.endsWith('/info/version')) {
        return jsonResponse({
          version: {
            core: { local: { version: 'v6.0.6' } },
            ftl: { local: { version: 'v6.1' } },
            web: { local: { version: 'v6.1' } },
          },
        });
      }
      if (url.endsWith('/stats/upstreams')) {
        return jsonResponse({
          upstreams: [
            { ip: '172.28.0.10', port: 53, name: 'unbound', count: 800, statistics: { response: 0.018 } },
            { ip: 'cache', name: 'cache', count: 400, statistics: { response: 0.0003 } },
          ],
        });
      }
      if (url.endsWith('/stats/query_types')) {
        return jsonResponse({
          types: { A: 750, HTTPS: 250 },
        });
      }
      if (url.endsWith('/history')) {
        return jsonResponse({
          history: [{ timestamp: 1735466400, total: 80, blocked: 20 }],
        });
      }
      if (url.includes('/stats/top_domains')) {
        return jsonResponse({
          domains: [{ domain: 'doubleclick.net', count: 42 }],
        });
      }
      if (url.includes('/stats/top_clients')) {
        return jsonResponse({
          clients: [{ ip: '192.168.1.24', name: 'MacBook.lan', count: 500 }],
        });
      }
      if (url.includes('/queries')) {
        return jsonResponse({
          queries: [
            {
              id: 77,
              time: 1735466400,
              type: 'HTTPS',
              domain: 'ads.example.com',
              client: { ip: '192.168.1.24', name: 'MacBook.lan' },
              status: 'GRAVITY',
              reply: { time: 0.0004 },
            },
          ],
          recordsTotal: 240,
          cursor: 76,
        });
      }
      if (url.endsWith('/domains')) {
        return jsonResponse({
          domains: [
            {
              id: 3,
              domain: 's.youtube.com',
              type: 'allow',
              kind: 'exact',
              comment: 'Keep history',
              date_added: 1735466400,
            },
          ],
        });
      }
      if (url.endsWith('/lists')) {
        return jsonResponse({
          lists: [
            {
              id: 1,
              address: 'https://small.oisd.nl',
              type: 'block',
              comment: 'OISD Small',
              enabled: true,
              number: 52000,
            },
          ],
        });
      }
      if (url.endsWith('/config/dns/hosts')) {
        return jsonResponse({
          config: { dns: { hosts: ['192.168.1.50 pihole.lan'] } },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const snapshot = await fetchLiveSnapshot({ sid: 'sid-ok', csrf: 'csrf-ok' });
    assert.equal(snapshot.stats.totalQueries, 1200);
    assert.equal(snapshot.stats.percentBlocked, 30);
    assert.equal(snapshot.telemetry.cpuPercent, 12.3);
    assert.equal(snapshot.telemetry.memoryPercent, 31.5);
    assert.equal(snapshot.telemetry.cpuTempC, 46.8);
    assert.equal(snapshot.telemetry.piholeVersion, 'v6.0.6');
    assert.equal(snapshot.upstreams[0].ip, '172.28.0.10#53');
    assert.equal(snapshot.upstreams[0].responseMs, 18);
    assert.equal(snapshot.queryTypes[0].type, 'A');
    assert.equal(snapshot.queryTypes[0].percent, 75);
    assert.equal(snapshot.topBlocked[0].name, 'doubleclick.net');
    assert.equal(snapshot.topClients[0].name, 'MacBook.lan');
    assert.equal(snapshot.queries[0].status, 'blocked');
    assert.equal(snapshot.queries[0].clientIp, '192.168.1.24');
    assert.equal(snapshot.totalQueriesAvailable, 240);
    assert.equal(snapshot.nextQueryCursor, 76);
    assert.equal(snapshot.rules[0].domain, 's.youtube.com');
    assert.equal(snapshot.blocklists[0].name, 'OISD Small');
    assert.equal(snapshot.localDns[0].domain, 'pihole.lan');
  });

  it('sends CSRF headers and proper URLs for domains, lists, Local DNS, and gravity', async () => {
    const calls: Array<{ url: string; method?: string; csrf?: string }> = [];
    globalThis.fetch = async (input, init) => {
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url: String(input), method: init?.method, csrf: hdrs['X-FTL-CSRF'] });
      if (String(input).endsWith('/action/gravity')) {
        return new Response('[i] Updating gravity...\n[✓] Done', { status: 200 });
      }
      return jsonResponse({ ok: true }, 200);
    };

    const session = { sid: 'sid-1', csrf: 'csrf-token-9' };
    await addLiveDomainRule(session, 'deny', 'tracker.test', 'block it');
    await deleteLiveDomainRule(session, 'deny', 'tracker.test');
    await toggleLiveList(session, 'https://small.oisd.nl', false, 'block');
    await addLiveLocalDns(session, '192.168.1.50', 'pihole.lan');
    await deleteLiveLocalDns(session, '192.168.1.50', 'pihole.lan');
    const output = await triggerLiveGravity(session);

    assert.equal(calls[0].url, '/pihole-api/domains/deny/exact');
    assert.equal(calls[0].csrf, 'csrf-token-9');
    assert.equal(calls[1].url, '/pihole-api/domains/deny/exact/tracker.test');
    assert.equal(calls[2].url, '/pihole-api/lists/https%3A%2F%2Fsmall.oisd.nl?type=block');
    assert.equal(calls[3].url, '/pihole-api/config/dns/hosts/192.168.1.50%20pihole.lan');
    assert.equal(calls[3].method, 'PUT');
    assert.equal(calls[4].url, '/pihole-api/config/dns/hosts/192.168.1.50%20pihole.lan');
    assert.equal(calls[4].method, 'DELETE');
    assert.match(output, /Done/);
  });

  it('passes server-side query filter parameters and downloads Teleporter ZIP', async () => {
    let seenQueryUrl = '';
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('/pihole-api/queries')) {
        seenQueryUrl = url;
        return jsonResponse({ queries: [], recordsFiltered: 12, cursor: 40 });
      }
      if (url.endsWith('/teleporter')) {
        return new Response(new Uint8Array([80, 75, 3, 4]), {
          status: 200,
          headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="pi-hole-teleporter.zip"',
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const qRes = await fetchLiveQueriesFiltered('sid-1', {
      domain: 'doubleclick',
      client: '192.168.1.24',
      length: 100,
      cursor: 55,
    });
    assert.match(seenQueryUrl, /length=100/);
    assert.match(seenQueryUrl, /domain=doubleclick/);
    assert.match(seenQueryUrl, /client=192\.168\.1\.24/);
    assert.match(seenQueryUrl, /cursor=55/);
    assert.equal(qRes.totalRecords, 12);
    assert.equal(qRes.nextCursor, 40);

    const backup = await downloadTeleporterBackup('sid-1');
    assert.equal(backup.filename, 'pi-hole-teleporter.zip');
    assert.equal(backup.blob.size, 4);
  });

  it('handles object-shaped fallback responses for individual fetch helpers', async () => {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes('top_domains')) return jsonResponse({ top_ads: { 'a.ads.test': 10 } });
      if (url.includes('top_clients')) return jsonResponse({ top_clients: { '192.168.1.9': 25 } });
      if (url.includes('/info/system')) return jsonResponse({ uptime: 3600, load: [0.1, 0.2, 0.3], memory: { used: 500, total: 2000 } });
      if (url.includes('/info/sensors')) return jsonResponse({ cpu_temperature: 51.2 });
      if (url.includes('/info/version')) return jsonResponse({});
      if (url.includes('/stats/upstreams')) return jsonResponse({ upstreams: [] });
      if (url.includes('/stats/query_types')) return jsonResponse({ query_types: { AAAA: 10 } });
      if (url.includes('/config/dns/hosts')) return jsonResponse({ hosts: [] });
      if (url.includes('/queries')) return jsonResponse({ queries: [] });
      if (url.includes('/domains')) return jsonResponse({ domains: [] });
      return jsonResponse({ lists: [] });
    };

    const [topDomains, topClients, queries, domains, lists, telemetry, upstreams, queryTypes, localDns] =
      await Promise.all([
        fetchLiveTopBlocked('sid-1'),
        fetchLiveTopClients('sid-1'),
        fetchLiveQueries('sid-1'),
        fetchLiveDomains('sid-1'),
        fetchLiveLists('sid-1'),
        fetchLiveTelemetry('sid-1'),
        fetchLiveUpstreams('sid-1'),
        fetchLiveQueryTypes('sid-1'),
        fetchLiveLocalDns('sid-1'),
      ]);

    assert.equal(topDomains[0].name, 'a.ads.test');
    assert.equal(topClients[0].name, '192.168.1.9');
    assert.equal(telemetry.memoryPercent, 25);
    assert.equal(telemetry.cpuTempC, 51.2);
    assert.equal(queryTypes[0].type, 'AAAA');
    assert.equal(upstreams.length, 0);
    assert.equal(localDns.length, 0);
    assert.equal(queries.length, 0);
    assert.equal(domains.length, 0);
    assert.equal(lists.length, 0);
  });
});
