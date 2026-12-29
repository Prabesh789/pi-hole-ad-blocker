import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  PiholeAuthError,
  addLiveDomainRule,
  aggregateHistoryInto2HourBuckets,
  authenticatePihole,
  deleteLiveDomainRule,
  fetchLiveDomains,
  fetchLiveLists,
  fetchLiveQueries,
  fetchLiveSnapshot,
  fetchLiveSummary,
  fetchLiveTopBlocked,
  fetchLiveTopClients,
  normalizeQueryStatus,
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

describe('Pi-hole v6 REST API client', () => {
  it('authenticates and returns session ID', async () => {
    globalThis.fetch = async (input, init) => {
      assert.equal(input, '/pihole-api/auth');
      assert.equal(init?.method, 'POST');
      return jsonResponse({ session: { valid: true, sid: 'sid-abc-123' } });
    };

    const sid = await authenticatePihole('secret');
    assert.equal(sid, 'sid-abc-123');
  });

  it('throws PiholeAuthError on HTTP 401 responses', async () => {
    globalThis.fetch = async () => new Response('Unauthorized', { status: 401 });

    await assert.rejects(
      () => fetchLiveSummary('expired-sid'),
      (err) => err instanceof PiholeAuthError
    );
  });

  it('parses summary, top blocked, top clients, queries, domains, and lists', async () => {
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
      throw new Error(`Unexpected URL: ${url}`);
    };

    const snapshot = await fetchLiveSnapshot('sid-ok');
    assert.equal(snapshot.stats.totalQueries, 1200);
    assert.equal(snapshot.stats.percentBlocked, 30);
    assert.equal(snapshot.stats.blockingEnabled, true);
    assert.equal(snapshot.topBlocked[0].name, 'doubleclick.net');
    assert.equal(snapshot.topClients[0].name, 'MacBook.lan');
    assert.equal(snapshot.topClients[0].sublabel, '192.168.1.24');
    assert.equal(snapshot.queries[0].status, 'blocked');
    assert.equal(snapshot.queries[0].replyMs, 0.4);
    assert.equal(snapshot.rules[0].domain, 's.youtube.com');
    assert.equal(snapshot.blocklists[0].name, 'OISD Small');
    assert.equal(snapshot.blocklists[0].domains, 52000);
  });

  it('sends proper mutation requests for domains, lists, and gravity', async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    globalThis.fetch = async (input, init) => {
      calls.push({ url: String(input), method: init?.method });
      if (String(input).endsWith('/action/gravity')) {
        return new Response('[i] Updating gravity...\n[✓] Done', { status: 200 });
      }
      return jsonResponse({ ok: true }, 200);
    };

    await addLiveDomainRule('sid-1', 'deny', 'tracker.test', 'block it');
    await deleteLiveDomainRule('sid-1', 'deny', 'tracker.test');
    await toggleLiveList('sid-1', 'https://small.oisd.nl', false, 'block');
    const output = await triggerLiveGravity('sid-1');

    assert.equal(calls[0].url, '/pihole-api/domains/deny/exact');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[1].url, '/pihole-api/domains/deny/exact/tracker.test');
    assert.equal(calls[1].method, 'DELETE');
    assert.equal(
      calls[2].url,
      '/pihole-api/lists/https%3A%2F%2Fsmall.oisd.nl?type=block'
    );
    assert.equal(calls[2].method, 'PUT');
    assert.match(output, /Done/);
  });

  it('handles object-shaped fallback responses for top domains and clients', async () => {
    globalThis.fetch = async (input) => {
      if (String(input).includes('top_domains')) {
        return jsonResponse({ top_ads: { 'a.ads.test': 10 } });
      }
      if (String(input).includes('top_clients')) {
        return jsonResponse({ top_clients: { '192.168.1.9': 25 } });
      }
      if (String(input).includes('/queries')) {
        return jsonResponse({ queries: [] });
      }
      if (String(input).includes('/domains')) {
        return jsonResponse({ domains: [] });
      }
      return jsonResponse({ lists: [] });
    };

    const [topDomains, topClients, queries, domains, lists] = await Promise.all([
      fetchLiveTopBlocked('sid-1'),
      fetchLiveTopClients('sid-1'),
      fetchLiveQueries('sid-1'),
      fetchLiveDomains('sid-1'),
      fetchLiveLists('sid-1'),
    ]);

    assert.equal(topDomains[0].name, 'a.ads.test');
    assert.equal(topClients[0].name, '192.168.1.9');
    assert.equal(queries.length, 0);
    assert.equal(domains.length, 0);
    assert.equal(lists.length, 0);
  });
});
