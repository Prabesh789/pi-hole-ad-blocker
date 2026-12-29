import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  DownloadCloud,
  ExternalLink,
  Globe,
  HardDrive,
  Layers,
  ListFilter,
  LogOut,
  Network,
  PauseCircle,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Thermometer,
  Trash2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  HOURLY_TRAFFIC,
  INITIAL_BLOCKLISTS,
  INITIAL_LOCAL_DNS,
  INITIAL_QUERIES,
  INITIAL_QUERY_TYPES,
  INITIAL_RULES,
  INITIAL_STATS,
  INITIAL_TELEMETRY,
  INITIAL_UPSTREAMS,
  SETUP_STEPS,
  TOP_BLOCKED_DOMAINS,
  TOP_CLIENTS,
} from './data/mockData';
import {
  PiholeAuthError,
  addLiveDomainRule,
  addLiveList,
  addLiveLocalDns,
  authenticatePiholeSession,
  deleteLiveDomainRule,
  deleteLiveLocalDns,
  downloadTeleporterBackup,
  fetchLiveQueriesFiltered,
  fetchLiveSnapshot,
  logoutPihole,
  setLiveBlocking,
  toggleLiveList,
  triggerLiveGravity,
} from './services/piholeApi';
import type {
  BlocklistEntry,
  CustomRule,
  HourlyTrafficPoint,
  LocalDnsRecord,
  PiholeSession,
  QueryEntry,
  QueryTypeStat,
  RankedItem,
  SummaryStats,
  SystemTelemetry,
  TabId,
  UpstreamStat,
} from './types';

const CHECKLIST_STORAGE_KEY = 'pihole-pi4-setup-checklist-v1';
const SESSION_STORAGE_KEY = 'pihole-v6-session-v2';

function formatCountdown(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatUptime(seconds: number): string {
  if (!seconds || seconds <= 0) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function loadSavedSession(): PiholeSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PiholeSession;
    return parsed?.sid ? parsed : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [stats, setStats] = useState<SummaryStats>(INITIAL_STATS);
  const [telemetry, setTelemetry] = useState<SystemTelemetry>(INITIAL_TELEMETRY);
  const [upstreams, setUpstreams] = useState<UpstreamStat[]>(INITIAL_UPSTREAMS);
  const [queryTypes, setQueryTypes] = useState<QueryTypeStat[]>(INITIAL_QUERY_TYPES);
  const [history, setHistory] = useState<HourlyTrafficPoint[]>(HOURLY_TRAFFIC);
  const [topBlocked, setTopBlocked] = useState<RankedItem[]>(TOP_BLOCKED_DOMAINS);
  const [topClients, setTopClients] = useState<RankedItem[]>(TOP_CLIENTS);
  const [queries, setQueries] = useState<QueryEntry[]>(INITIAL_QUERIES);
  const [totalQueriesAvailable, setTotalQueriesAvailable] = useState<number>(INITIAL_QUERIES.length);
  const [nextQueryCursor, setNextQueryCursor] = useState<number | null>(null);
  const [blocklists, setBlocklists] = useState<BlocklistEntry[]>(INITIAL_BLOCKLISTS);
  const [rules, setRules] = useState<CustomRule[]>(INITIAL_RULES);
  const [localDns, setLocalDns] = useState<LocalDnsRecord[]>(INITIAL_LOCAL_DNS);

  // Live API connection state
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [session, setSession] = useState<PiholeSession | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [liveTail, setLiveTail] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [apiPassword, setApiPassword] = useState('');
  const [connectError, setConnectError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  // Query log filters & server-side search
  const [searchTerm, setSearchTerm] = useState('');
  const [clientFilter, setClientFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'blocked' | 'allowed'>('all');
  const [queryLimit, setQueryLimit] = useState<number>(50);
  const [isLoadingQueries, setIsLoadingQueries] = useState(false);

  // Quick rule, blocklist & Local DNS inputs
  const [quickDomain, setQuickDomain] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [newListUrl, setNewListUrl] = useState('');
  const [newListComment, setNewListComment] = useState('');
  const [newDnsIp, setNewDnsIp] = useState('');
  const [newDnsDomain, setNewDnsDomain] = useState('');
  const [isUpdatingGravity, setIsUpdatingGravity] = useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const [gravityOutput, setGravityOutput] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Hovered chart bar
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);

  // Interactive Setup Checklist persisted in localStorage
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const resetToDemoData = useCallback(() => {
    setMode('demo');
    setSession(null);
    setLiveTail(false);
    setLastSyncedAt(null);
    setStats(INITIAL_STATS);
    setTelemetry(INITIAL_TELEMETRY);
    setUpstreams(INITIAL_UPSTREAMS);
    setQueryTypes(INITIAL_QUERY_TYPES);
    setHistory(HOURLY_TRAFFIC);
    setTopBlocked(TOP_BLOCKED_DOMAINS);
    setTopClients(TOP_CLIENTS);
    setQueries(INITIAL_QUERIES);
    setTotalQueriesAvailable(INITIAL_QUERIES.length);
    setNextQueryCursor(null);
    setBlocklists(INITIAL_BLOCKLISTS);
    setRules(INITIAL_RULES);
    setLocalDns(INITIAL_LOCAL_DNS);
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof PiholeAuthError) {
        resetToDemoData();
        setConnectError('Your Pi-hole v6 session expired. Sign in again to resume live mode.');
        setConnectOpen(true);
        showToast('Session expired — please reconnect');
        return;
      }
      showToast(err instanceof Error ? err.message : fallbackMessage);
    },
    [resetToDemoData, showToast]
  );

  const syncLiveSnapshot = useCallback(
    async (
      activeSession: PiholeSession,
      overrides?: { domain?: string; client?: string | null; length?: number }
    ) => {
      const domainArg = overrides?.domain !== undefined ? overrides.domain : searchTerm;
      const clientArg = overrides?.client !== undefined ? overrides.client : clientFilter;
      const lengthArg = overrides?.length ?? queryLimit;

      const snapshot = await fetchLiveSnapshot(activeSession, {
        domain: domainArg || undefined,
        client: clientArg || undefined,
        length: lengthArg,
      });

      setStats(snapshot.stats);
      setTelemetry(snapshot.telemetry);
      setUpstreams(snapshot.upstreams);
      setQueryTypes(snapshot.queryTypes);
      setHistory(snapshot.history);
      setTopBlocked(snapshot.topBlocked);
      setTopClients(snapshot.topClients);
      setQueries(snapshot.queries);
      setTotalQueriesAvailable(snapshot.totalQueriesAvailable);
      setNextQueryCursor(snapshot.nextQueryCursor);
      setRules(snapshot.rules);
      setBlocklists(snapshot.blocklists);
      setLocalDns(snapshot.localDns);
      setLastSyncedAt(new Date().toTimeString().slice(0, 8));
    },
    [searchTerm, clientFilter, queryLimit]
  );

  const runLiveQuerySearch = useCallback(
    async (
      activeSession: PiholeSession,
      opts: { domain?: string; client?: string | null; length?: number; cursor?: number; append?: boolean } = {}
    ) => {
      setIsLoadingQueries(true);
      try {
        const result = await fetchLiveQueriesFiltered(activeSession, {
          domain: (opts.domain !== undefined ? opts.domain : searchTerm) || undefined,
          client: (opts.client !== undefined ? opts.client : clientFilter) || undefined,
          length: opts.length ?? queryLimit,
          cursor: opts.cursor,
        });
        setQueries((prev) => (opts.append ? [...prev, ...result.queries] : result.queries));
        setTotalQueriesAvailable(result.totalRecords);
        setNextQueryCursor(result.nextCursor);
        setLastSyncedAt(new Date().toTimeString().slice(0, 8));
      } catch (err) {
        handleApiError(err, 'Could not fetch live query log');
      } finally {
        setIsLoadingQueries(false);
      }
    },
    [searchTerm, clientFilter, queryLimit, handleApiError]
  );

  // Restore saved session on mount if still valid
  useEffect(() => {
    const saved = loadSavedSession();
    if (!saved) return;

    let cancelled = false;
    fetchLiveSnapshot(saved, { length: 50 })
      .then((snapshot) => {
        if (cancelled) return;
        setSession(saved);
        setMode('live');
        setStats(snapshot.stats);
        setTelemetry(snapshot.telemetry);
        setUpstreams(snapshot.upstreams);
        setQueryTypes(snapshot.queryTypes);
        setHistory(snapshot.history);
        setTopBlocked(snapshot.topBlocked);
        setTopClients(snapshot.topClients);
        setQueries(snapshot.queries);
        setTotalQueriesAvailable(snapshot.totalQueriesAvailable);
        setNextQueryCursor(snapshot.nextQueryCursor);
        setRules(snapshot.rules);
        setBlocklists(snapshot.blocklists);
        setLocalDns(snapshot.localDns);
        setLastSyncedAt(new Date().toTimeString().slice(0, 8));
      })
      .catch(() => {
        try {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-refresh full snapshot in live mode every 15s
  useEffect(() => {
    if (mode !== 'live' || !session || !autoRefresh) return;
    const interval = window.setInterval(() => {
      syncLiveSnapshot(session).catch((err) => {
        if (err instanceof PiholeAuthError) {
          handleApiError(err, 'Session expired');
        }
      });
    }, 15000);
    return () => window.clearInterval(interval);
  }, [mode, session, autoRefresh, syncLiveSnapshot, handleApiError]);

  // Live Tail: rapid 3s query-log refresh when enabled on Query Log tab
  useEffect(() => {
    if (mode !== 'live' || !session || !liveTail || activeTab !== 'queries') return;
    const interval = window.setInterval(() => {
      runLiveQuerySearch(session);
    }, 3000);
    return () => window.clearInterval(interval);
  }, [mode, session, liveTail, activeTab, runLiveQuerySearch]);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(completedSteps));
    } catch {
      // Ignore storage errors in private browsing
    }
  }, [completedSteps]);

  // Countdown tick when blocking is paused
  useEffect(() => {
    if (stats.blockingEnabled || !stats.pauseRemainingSeconds) return;
    const interval = window.setInterval(() => {
      setStats((prev) => {
        if (!prev.pauseRemainingSeconds || prev.pauseRemainingSeconds <= 1) {
          return { ...prev, blockingEnabled: true, pauseRemainingSeconds: null };
        }
        return { ...prev, pauseRemainingSeconds: prev.pauseRemainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [stats.blockingEnabled, stats.pauseRemainingSeconds]);

  const piholeAdminUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'http://localhost:8080/admin';
    const host = window.location.hostname || 'localhost';
    return `http://${host}:8080/admin`;
  }, []);

  const filteredQueries = useMemo(() => {
    return queries.filter((q) => {
      const matchesSearch =
        !searchTerm.trim() ||
        q.domain.toLowerCase().includes(searchTerm.toLowerCase()) ||
        q.client.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesClient =
        !clientFilter ||
        q.client.toLowerCase().includes(clientFilter.toLowerCase()) ||
        (q.clientIp && q.clientIp === clientFilter);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'blocked' && q.status === 'blocked') ||
        (statusFilter === 'allowed' && q.status !== 'blocked');
      return matchesSearch && matchesClient && matchesStatus;
    });
  }, [queries, searchTerm, clientFilter, statusFilter]);

  const maxTraffic = useMemo(() => {
    return Math.max(...history.map((p) => p.allowed + p.blocked), 1);
  }, [history]);

  const completedCount = useMemo(() => {
    return SETUP_STEPS.filter((step) => completedSteps[step.id]).length;
  }, [completedSteps]);

  const recommendedUnsubscribedLists = useMemo(() => {
    if (mode !== 'live') return [];
    const existingUrls = new Set(blocklists.map((l) => l.url.trim().toLowerCase()));
    return INITIAL_BLOCKLISTS.filter(
      (item) => !existingUrls.has(item.url.trim().toLowerCase())
    );
  }, [mode, blocklists]);

  const handleDrillDownClient = (clientItem: RankedItem) => {
    const targetClient = clientItem.sublabel || clientItem.name;
    setClientFilter(targetClient);
    setActiveTab('queries');
    if (mode === 'live' && session) {
      runLiveQuerySearch(session, { client: targetClient });
    }
    showToast(`Filtered Query Log to ${clientItem.name}`);
  };

  const handleClearClientFilter = () => {
    setClientFilter(null);
    if (mode === 'live' && session) {
      runLiveQuerySearch(session, { client: null });
    }
  };

  const handleToggleBlocking = async (enable: boolean, durationSeconds: number | null = null) => {
    if (mode === 'live' && session) {
      try {
        await setLiveBlocking(session, enable, durationSeconds);
        await syncLiveSnapshot(session);
        showToast(
          enable
            ? 'Pi-hole DNS blocking resumed'
            : `Pi-hole paused for ${Math.round((durationSeconds ?? 300) / 60)} min`
        );
      } catch (err) {
        handleApiError(err, 'Failed to update Pi-hole blocking status');
      }
      return;
    }

    setStats((prev) => ({
      ...prev,
      blockingEnabled: enable,
      pauseRemainingSeconds: enable ? null : durationSeconds,
    }));
    showToast(
      enable
        ? 'Protection enabled (Demo Mode)'
        : `Protection paused for ${Math.round((durationSeconds ?? 300) / 60)} min (Demo Mode)`
    );
  };

  const handleConnectLive = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectError(null);
    setIsConnecting(true);
    try {
      const nextSession = await authenticatePiholeSession(apiPassword);
      await syncLiveSnapshot(nextSession);
      setSession(nextSession);
      setMode('live');
      try {
        sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
      } catch {
        // Ignore storage errors
      }
      setConnectOpen(false);
      setApiPassword('');
      showToast('Connected to live Pi-hole v6 API');
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? `${err.message}. Ensure Pi-hole v6 is running via Docker Compose.`
          : 'Could not reach Pi-hole v6 API.'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnectLive = async () => {
    if (session) {
      await logoutPihole(session);
    }
    resetToDemoData();
    showToast('Disconnected — switched to Skeleton Preview Mode');
  };

  const handleRefreshStats = async () => {
    if (mode === 'live' && session) {
      setIsRefreshing(true);
      try {
        await syncLiveSnapshot(session);
        showToast('Live metrics, telemetry, queries & lists refreshed');
      } catch (err) {
        handleApiError(err, 'Refresh failed — check Pi-hole container');
      } finally {
        setIsRefreshing(false);
      }
      return;
    }

    setStats((prev) => {
      const added = Math.floor(Math.random() * 18) + 4;
      const blocked = Math.floor(added * 0.3);
      const nextTotal = prev.totalQueries + added;
      const nextBlocked = prev.queriesBlocked + blocked;
      return {
        ...prev,
        totalQueries: nextTotal,
        queriesBlocked: nextBlocked,
        percentBlocked: Number(((nextBlocked / nextTotal) * 100).toFixed(1)),
      };
    });
    showToast('Simulated new DNS queries (Demo Mode)');
  };

  const handleAddRule = async (type: 'allow' | 'deny') => {
    const clean = quickDomain.trim().toLowerCase();
    if (!clean) return;

    const note =
      quickNote.trim() || (type === 'allow' ? 'Added to allowlist' : 'Added to denylist');

    if (mode === 'live' && session) {
      try {
        await addLiveDomainRule(session, type, clean, note);
        await syncLiveSnapshot(session);
        setQuickDomain('');
        setQuickNote('');
        showToast(`${type === 'allow' ? 'Allowlisted' : 'Blocked'} ${clean} on Pi-hole`);
      } catch (err) {
        handleApiError(err, `Failed to ${type} ${clean}`);
      }
      return;
    }

    const nextRule: CustomRule = {
      id: `rule-${Date.now()}`,
      domain: clean,
      type,
      kind: 'exact',
      note,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setRules((prev) => [nextRule, ...prev]);
    setQuickDomain('');
    setQuickNote('');
    showToast(`${type === 'allow' ? 'Allowlisted' : 'Blocked'} ${clean} (Demo Mode)`);
  };

  const handleDeleteRule = async (rule: CustomRule) => {
    if (mode === 'live' && session) {
      try {
        await deleteLiveDomainRule(session, rule.type, rule.domain, rule.kind ?? 'exact');
        await syncLiveSnapshot(session);
        showToast(`Removed ${rule.domain} from Pi-hole`);
      } catch (err) {
        handleApiError(err, `Failed to remove ${rule.domain}`);
      }
      return;
    }

    setRules((prev) => prev.filter((item) => item.id !== rule.id));
    showToast(`Removed ${rule.domain} (Demo Mode)`);
  };

  const handleQueryAction = async (query: QueryEntry, action: 'allow' | 'deny') => {
    if (mode === 'live' && session) {
      try {
        await addLiveDomainRule(
          session,
          action,
          query.domain,
          `Added from Query Log (${query.client})`
        );
        await syncLiveSnapshot(session);
        showToast(`${action === 'allow' ? 'Allowed' : 'Blocked'} ${query.domain} on Pi-hole`);
      } catch (err) {
        handleApiError(err, `Failed to ${action} ${query.domain}`);
      }
      return;
    }

    setQueries((prev) =>
      prev.map((item) =>
        item.id === query.id
          ? { ...item, status: action === 'allow' ? 'allowed' : 'blocked' }
          : item
      )
    );
    setRules((prev) => {
      if (prev.some((r) => r.domain === query.domain && r.type === action)) return prev;
      return [
        {
          id: `rule-${Date.now()}`,
          domain: query.domain,
          type: action,
          kind: 'exact',
          note: `Added from Query Log (${query.client})`,
          createdAt: new Date().toISOString().slice(0, 10),
        },
        ...prev,
      ];
    });
    showToast(`${action === 'allow' ? 'Allowed' : 'Blocked'} ${query.domain} (Demo Mode)`);
  };

  const handleToggleBlocklist = async (list: BlocklistEntry) => {
    const nextEnabled = !list.enabled;

    if (mode === 'live' && session) {
      try {
        await toggleLiveList(session, list.url, nextEnabled, list.listType ?? 'block');
        await syncLiveSnapshot(session);
        showToast(
          `${nextEnabled ? 'Enabled' : 'Disabled'} ${list.name} — run Gravity Update to apply`
        );
      } catch (err) {
        handleApiError(err, `Failed to update ${list.name}`);
      }
      return;
    }

    setBlocklists((prev) =>
      prev.map((item) =>
        item.id === list.id ? { ...item, enabled: nextEnabled } : item
      )
    );
    showToast(`${nextEnabled ? 'Enabled' : 'Disabled'} ${list.name} (Demo Mode)`);
  };

  const handleAddBlocklist = async (urlToAdd: string, commentToAdd?: string) => {
    const cleanUrl = urlToAdd.trim();
    if (!cleanUrl) return;

    if (mode === 'live' && session) {
      try {
        await addLiveList(session, cleanUrl, commentToAdd);
        await syncLiveSnapshot(session);
        setNewListUrl('');
        setNewListComment('');
        showToast('Blocklist added — run Gravity Update to download domains');
      } catch (err) {
        handleApiError(err, 'Failed to add blocklist');
      }
      return;
    }

    setBlocklists((prev) => [
      {
        id: `bl-${Date.now()}`,
        name: commentToAdd?.trim() || cleanUrl,
        url: cleanUrl,
        category: 'Custom List',
        domains: 0,
        enabled: true,
        listType: 'block',
      },
      ...prev,
    ]);
    setNewListUrl('');
    setNewListComment('');
    showToast('Blocklist added (Demo Mode)');
  };

  const handleRunGravity = async () => {
    if (mode !== 'live' || !session) {
      showToast('Simulated Gravity refresh (Demo Mode) — connect live API to update Pi-hole');
      return;
    }

    setIsUpdatingGravity(true);
    setGravityOutput(null);
    try {
      const output = await triggerLiveGravity(session);
      const trimmed = output.trim().split('\n').slice(-18).join('\n');
      setGravityOutput(trimmed || 'Gravity update completed.');
      await syncLiveSnapshot(session);
      showToast('Pi-hole Gravity update complete');
    } catch (err) {
      handleApiError(err, 'Gravity update failed');
    } finally {
      setIsUpdatingGravity(false);
    }
  };

  const handleAddLocalDns = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = newDnsIp.trim();
    const cleanDomain = newDnsDomain.trim().toLowerCase();
    if (!cleanIp || !cleanDomain) return;

    if (mode === 'live' && session) {
      try {
        await addLiveLocalDns(session, cleanIp, cleanDomain);
        await syncLiveSnapshot(session);
        setNewDnsIp('');
        setNewDnsDomain('');
        showToast(`Added Local DNS record ${cleanDomain} → ${cleanIp}`);
      } catch (err) {
        handleApiError(err, 'Failed to add Local DNS record');
      }
      return;
    }

    setLocalDns((prev) => [
      { id: `dns-${Date.now()}`, ip: cleanIp, domain: cleanDomain },
      ...prev,
    ]);
    setNewDnsIp('');
    setNewDnsDomain('');
    showToast(`Added ${cleanDomain} → ${cleanIp} (Demo Mode)`);
  };

  const handleDeleteLocalDns = async (record: LocalDnsRecord) => {
    if (mode === 'live' && session) {
      try {
        await deleteLiveLocalDns(session, record.ip, record.domain);
        await syncLiveSnapshot(session);
        showToast(`Removed Local DNS record ${record.domain}`);
      } catch (err) {
        handleApiError(err, 'Failed to delete Local DNS record');
      }
      return;
    }

    setLocalDns((prev) => prev.filter((item) => item.id !== record.id));
    showToast(`Removed ${record.domain} (Demo Mode)`);
  };

  const handleDownloadTeleporter = async () => {
    if (mode !== 'live' || !session) {
      showToast('Connect Live API to download a real Pi-hole v6 Teleporter backup (.zip)');
      return;
    }

    setIsDownloadingBackup(true);
    try {
      const { blob, filename } = await downloadTeleporterBackup(session);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${filename}`);
    } catch (err) {
      handleApiError(err, 'Teleporter backup download failed');
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const handleCopyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast('Copy failed — select command manually');
    }
  };

  const navItems: { id: TabId; label: string; icon: typeof Shield }[] = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'queries', label: 'Query Log', icon: ListFilter },
    { id: 'lists', label: 'Blocklists & Rules', icon: Layers },
    { id: 'dns', label: 'Local DNS & Backup', icon: Network },
    { id: 'setup', label: 'Pi 4 Setup Plan', icon: ClipboardCheck },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-slate-900/60 backdrop-blur flex flex-col">
        <div className="p-5 flex items-center justify-between lg:block">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-white">
                Pi-hole Command
              </h1>
              <p className="text-xs text-slate-400">Raspberry Pi 4 · Ubuntu</p>
            </div>
          </div>

          <a
            href={piholeAdminUrl}
            target="_blank"
            rel="noreferrer"
            className="lg:hidden inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
          >
            Admin <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <nav className="px-3 pb-3 lg:pb-6 flex lg:flex-col gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
                {item.id === 'setup' && (
                  <span className="ml-auto text-[11px] px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300">
                    {completedCount}/{SETUP_STEPS.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block px-4 pb-5 mt-auto">
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Server className="h-3.5 w-3.5 text-cyan-400" />
                Pi-hole Engine
              </span>
              <span className="text-emerald-400 font-medium font-mono">
                {telemetry.piholeVersion || 'v6 Docker'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Domains Blocked</span>
              <span className="font-mono text-slate-200">
                {stats.domainsOnBlocklist.toLocaleString()}
              </span>
            </div>
            {telemetry.cpuTempC !== null && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Pi 4 Temp</span>
                <span
                  className={`font-mono ${
                    telemetry.cpuTempC >= 70
                      ? 'text-rose-300'
                      : telemetry.cpuTempC >= 58
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  {telemetry.cpuTempC}°C
                </span>
              </div>
            )}
            {lastSyncedAt && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Last Synced</span>
                <span className="font-mono text-cyan-300">{lastSyncedAt}</span>
              </div>
            )}
            <a
              href={piholeAdminUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors"
            >
              Open Official Admin UI
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium border ${
                stats.blockingEnabled
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  stats.blockingEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              {stats.blockingEnabled
                ? 'DNS Blocking Active'
                : `Paused (${formatCountdown(stats.pauseRemainingSeconds) || 'indefinite'})`}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                mode === 'live'
                  ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              <Wifi className="h-3 w-3" />
              {mode === 'live' ? 'Live Pi-hole API' : 'Skeleton Preview Mode'}
            </span>

            {mode === 'live' && (
              <button
                onClick={() => setAutoRefresh((prev) => !prev)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                  autoRefresh
                    ? 'bg-slate-900 text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-900 text-slate-400 border-slate-700'
                }`}
              >
                Auto-sync: {autoRefresh ? '15s' : 'Off'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleRefreshStats}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {mode === 'live' ? (
              <button
                onClick={handleDisconnectLive}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Disconnect
              </button>
            ) : (
              <button
                onClick={() => setConnectOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                Connect Live API
              </button>
            )}
          </div>
        </header>

        <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <>
              {/* Pi 4 Live Host Telemetry Strip */}
              <section className="rounded-2xl border border-slate-800 bg-slate-900/50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex flex-wrap items-center gap-5">
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                    CPU:{' '}
                    <strong className="font-mono text-white">
                      {telemetry.cpuPercent !== null ? `${telemetry.cpuPercent}%` : '—'}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <HardDrive className="h-3.5 w-3.5 text-violet-400" />
                    RAM:{' '}
                    <strong className="font-mono text-white">
                      {telemetry.memoryPercent !== null ? `${telemetry.memoryPercent}%` : '—'}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <Thermometer className="h-3.5 w-3.5 text-emerald-400" />
                    Temp:{' '}
                    <strong className="font-mono text-white">
                      {telemetry.cpuTempC !== null ? `${telemetry.cpuTempC}°C` : '—'}
                    </strong>
                  </span>
                  <span className="text-slate-400">
                    Uptime:{' '}
                    <strong className="font-mono text-slate-200">
                      {formatUptime(telemetry.uptimeSeconds)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                  {telemetry.ftlVersion && <span>FTL {telemetry.ftlVersion}</span>}
                  {telemetry.loadAvg.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      load {telemetry.loadAvg.join(' / ')}
                    </span>
                  )}
                </div>
              </section>

              {/* KPI Grid */}
              <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                    <span>Total DNS Queries (24h)</span>
                    <Globe className="h-4 w-4 text-cyan-400" />
                  </div>
                  <p className="mt-3 text-3xl font-semibold tracking-tight font-mono text-white">
                    {stats.totalQueries.toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Across all LAN & Wi-Fi devices
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                    <span>Queries Blocked</span>
                    <Ban className="h-4 w-4 text-rose-400" />
                  </div>
                  <p className="mt-3 text-3xl font-semibold tracking-tight font-mono text-rose-300">
                    {stats.queriesBlocked.toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Ads, trackers & telemetry dropped
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                    <span>Block Rate</span>
                    <ShieldAlert className="h-4 w-4 text-emerald-400" />
                  </div>
                  <p className="mt-3 text-3xl font-semibold tracking-tight font-mono text-emerald-300">
                    {stats.percentBlocked}%
                  </p>
                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all"
                      style={{ width: `${Math.min(stats.percentBlocked, 100)}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
                    <span>Active Clients</span>
                    <Users className="h-4 w-4 text-violet-400" />
                  </div>
                  <p className="mt-3 text-3xl font-semibold tracking-tight font-mono text-white">
                    {stats.activeClients}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Protected via router LAN DHCP
                  </p>
                </div>
              </section>

              {/* Chart + Quick Controls */}
              <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                {/* 24h Traffic Chart */}
                <div className="xl:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        24-Hour DNS Traffic
                      </h2>
                      <p className="text-xs text-slate-400">
                        Allowed vs. blocked queries aggregated in 2-hour windows
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-400">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-cyan-500/80" />
                        Allowed
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-rose-500/85" />
                        Blocked
                      </span>
                    </div>
                  </div>

                  {history.length === 0 ? (
                    <div className="flex-1 h-52 flex items-center justify-center text-xs text-slate-500">
                      No historical query intervals reported yet. Traffic will appear once devices send DNS queries.
                    </div>
                  ) : (
                    <div className="flex-1 flex items-end gap-2 sm:gap-3 h-52 pt-4">
                      {history.map((point, idx) => {
                        const total = point.allowed + point.blocked;
                        const heightPct = total > 0 ? Math.max((total / maxTraffic) * 100, 4) : 2;
                        const blockedPct = total > 0 ? (point.blocked / total) * 100 : 0;
                        const isHovered = hoveredHour === idx;
                        return (
                          <div
                            key={`${point.hour}-${idx}`}
                            onMouseEnter={() => setHoveredHour(idx)}
                            onMouseLeave={() => setHoveredHour(null)}
                            className="relative flex-1 h-full flex flex-col items-center justify-end group"
                          >
                            {isHovered && (
                              <div className="absolute -top-2 -translate-y-full z-10 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] whitespace-nowrap shadow-xl pointer-events-none">
                                <p className="font-semibold text-white">{point.hour}</p>
                                <p className="text-cyan-300">
                                  Allowed: {point.allowed.toLocaleString()}
                                </p>
                                <p className="text-rose-300">
                                  Blocked: {point.blocked.toLocaleString()}
                                </p>
                              </div>
                            )}

                            <div
                              className="w-full max-w-9 rounded-t-md overflow-hidden flex flex-col justify-end bg-slate-800/40 transition-all duration-200 group-hover:brightness-110"
                              style={{ height: `${heightPct}%` }}
                            >
                              <div
                                className="w-full bg-rose-500/85"
                                style={{ height: `${blockedPct}%` }}
                              />
                              <div className="w-full flex-1 bg-cyan-500/75" />
                            </div>
                            <span className="mt-2 text-[10px] font-mono text-slate-500">
                              {point.hour.slice(0, 2)}h
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick Controls */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-5">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Protection Controls
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Temporarily pause blocking when troubleshooting a site
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {stats.blockingEnabled ? (
                      <>
                        <button
                          onClick={() => handleToggleBlocking(false, 300)}
                          className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors cursor-pointer"
                        >
                          <PauseCircle className="h-4 w-4" />
                          Pause 5 min
                        </button>
                        <button
                          onClick={() => handleToggleBlocking(false, 900)}
                          className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors cursor-pointer"
                        >
                          <PauseCircle className="h-4 w-4" />
                          Pause 15 min
                        </button>
                        <button
                          onClick={() => handleToggleBlocking(false, 1800)}
                          className="col-span-2 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium bg-slate-800/70 hover:bg-slate-800 text-slate-300 border border-slate-700/80 transition-colors cursor-pointer"
                        >
                          <PauseCircle className="h-4 w-4" />
                          Pause 30 min
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => handleToggleBlocking(true)}
                        className="col-span-2 flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer"
                      >
                        <PlayCircle className="h-4 w-4" />
                        Resume Protection Now
                      </button>
                    )}
                  </div>

                  <div className="border-t border-slate-800 pt-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Quick Domain Rule
                    </h3>
                    <input
                      type="text"
                      value={quickDomain}
                      onChange={(e) => setQuickDomain(e.target.value)}
                      placeholder="e.g. ads.example.com"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => handleAddRule('allow')}
                        className="px-3 py-2 rounded-xl text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition-colors cursor-pointer"
                      >
                        + Allowlist
                      </button>
                      <button
                        onClick={() => handleAddRule('deny')}
                        className="px-3 py-2 rounded-xl text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
                      >
                        + Block Domain
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Upstream DNS & Query Types */}
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Upstream DNS Destinations
                      </h2>
                      <p className="text-xs text-slate-400">
                        Cache, Gravity, Cloudflare/Quad9, or local Unbound share
                      </p>
                    </div>
                  </div>
                  {upstreams.length === 0 ? (
                    <p className="text-xs text-slate-500">No upstream routing data yet.</p>
                  ) : (
                    <div className="space-y-3.5">
                      {upstreams.map((up) => (
                        <div key={up.id} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <div className="truncate">
                              <span className="font-mono text-slate-200">{up.name}</span>
                              {up.ip !== up.name && (
                                <span className="ml-2 font-mono text-[11px] text-slate-500">
                                  {up.ip}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0 font-mono">
                              {up.responseMs !== null && (
                                <span className="text-[11px] text-slate-400">
                                  {up.responseMs} ms
                                </span>
                              )}
                              <span className="text-emerald-300">{up.percent}%</span>
                            </div>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500/80"
                              style={{ width: `${Math.min(up.percent, 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="mb-4">
                    <h2 className="text-sm font-semibold text-white">Query Type Breakdown</h2>
                    <p className="text-xs text-slate-400">
                      IPv4 (A), IPv6 (AAAA), HTTPS/SVCB, and LAN reverse lookups
                    </p>
                  </div>
                  {queryTypes.length === 0 ? (
                    <p className="text-xs text-slate-500">No query type breakdown yet.</p>
                  ) : (
                    <div className="space-y-3.5">
                      {queryTypes.map((qt) => (
                        <div key={qt.type} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-semibold text-slate-200">
                              {qt.type}
                            </span>
                            <span className="font-mono text-violet-300">
                              {qt.count.toLocaleString()} ({qt.percent}%)
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-violet-500/80"
                              style={{ width: `${Math.min(qt.percent, 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Top Blocked + Top Clients (with Drilldown) */}
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <h2 className="text-sm font-semibold text-white mb-4">
                    Top Blocked Domains
                  </h2>
                  {topBlocked.length === 0 ? (
                    <p className="text-xs text-slate-500">No blocked domains recorded yet.</p>
                  ) : (
                    <div className="space-y-3.5">
                      {topBlocked.map((item) => {
                        const maxCount = Math.max(topBlocked[0]?.count ?? 1, 1);
                        const pct = Math.round((item.count / maxCount) * 100);
                        return (
                          <div key={item.name} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs gap-2">
                              <span className="font-mono text-slate-200 truncate">
                                {item.name}
                              </span>
                              <span className="font-mono text-rose-300 shrink-0">
                                {item.count.toLocaleString()}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-rose-500/80"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-white">Top Network Clients</h2>
                    <span className="text-[11px] text-slate-400">Click device to inspect queries</span>
                  </div>
                  {topClients.length === 0 ? (
                    <p className="text-xs text-slate-500">No active clients recorded yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {topClients.map((item) => {
                        const maxCount = Math.max(topClients[0]?.count ?? 1, 1);
                        const pct = Math.round((item.count / maxCount) * 100);
                        return (
                          <button
                            key={`${item.name}-${item.sublabel ?? ''}`}
                            onClick={() => handleDrillDownClient(item)}
                            className="w-full text-left rounded-xl px-2.5 py-2 -mx-2.5 hover:bg-slate-800/60 transition-colors space-y-1.5 group cursor-pointer"
                          >
                            <div className="flex items-center justify-between text-xs gap-2">
                              <div className="truncate flex items-center gap-1.5">
                                <span className="text-slate-200 font-medium group-hover:text-cyan-300 transition-colors">
                                  {item.name}
                                </span>
                                {item.sublabel && (
                                  <span className="font-mono text-slate-500">
                                    {item.sublabel}
                                  </span>
                                )}
                                <ArrowUpRight className="h-3 w-3 text-slate-500 group-hover:text-cyan-300 shrink-0" />
                              </div>
                              <span className="font-mono text-cyan-300 shrink-0">
                                {item.count.toLocaleString()}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-cyan-500/80"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {/* QUERY LOG TAB */}
          {activeTab === 'queries' && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
              <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-sm font-semibold text-white">Recent DNS Queries</h2>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      showing {filteredQueries.length} / {totalQueriesAvailable.toLocaleString()}
                    </span>
                    {clientFilter && (
                      <button
                        onClick={handleClearClientFilter}
                        className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 cursor-pointer"
                      >
                        Client: {clientFilter}
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Server-side domain & client search, live tail, and 1-click allow/block
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (mode === 'live' && session) {
                        runLiveQuerySearch(session);
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <div className="relative">
                      <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search domain or client..."
                        className="pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                      />
                    </div>
                    {mode === 'live' && (
                      <button
                        type="submit"
                        disabled={isLoadingQueries}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                      >
                        Search
                      </button>
                    )}
                  </form>

                  <select
                    aria-label="Query page size"
                    value={queryLimit}
                    onChange={(e) => {
                      const nextLimit = Number(e.target.value);
                      setQueryLimit(nextLimit);
                      if (mode === 'live' && session) {
                        runLiveQuerySearch(session, { length: nextLimit });
                      }
                    }}
                    className="px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200"
                  >
                    <option value={50}>50 rows</option>
                    <option value={100}>100 rows</option>
                    <option value={250}>250 rows</option>
                  </select>

                  <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
                    {(['all', 'blocked', 'allowed'] as const).map((filter) => (
                      <button
                        key={filter}
                        onClick={() => setStatusFilter(filter)}
                        className={`px-2.5 py-1 rounded-md capitalize transition-colors cursor-pointer ${
                          statusFilter === filter
                            ? 'bg-slate-800 text-white font-medium'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>

                  {mode === 'live' && (
                    <button
                      onClick={() => setLiveTail((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        liveTail
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <Radio className={`h-3.5 w-3.5 ${liveTail ? 'animate-pulse' : ''}`} />
                      Live Tail {liveTail ? '(3s)' : 'Off'}
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4 font-medium">Time</th>
                      <th className="py-3 px-4 font-medium">Type</th>
                      <th className="py-3 px-4 font-medium">Domain</th>
                      <th className="py-3 px-4 font-medium">Client</th>
                      <th className="py-3 px-4 font-medium">Reply</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredQueries.map((q) => (
                      <tr key={q.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                          {q.timestamp}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">{q.type}</td>
                        <td className="py-3 px-4 font-mono text-slate-100">{q.domain}</td>
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                          <button
                            onClick={() => {
                              const ip = q.clientIp || q.client;
                              setClientFilter(ip);
                              if (mode === 'live' && session) {
                                runLiveQuerySearch(session, { client: ip });
                              }
                            }}
                            className="hover:text-cyan-300 transition-colors cursor-pointer"
                            title="Filter by this client"
                          >
                            {q.client}
                          </button>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                          {q.replyMs > 0 ? `${q.replyMs} ms` : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                              q.status === 'blocked'
                                ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                                : q.status === 'cached'
                                  ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                                  : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            {q.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {q.status === 'blocked' ? (
                            <button
                              onClick={() => handleQueryAction(q, 'allow')}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 cursor-pointer"
                            >
                              Allow
                            </button>
                          ) : (
                            <button
                              onClick={() => handleQueryAction(q, 'deny')}
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer"
                            >
                              Block
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredQueries.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          No queries match your current filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {mode === 'live' && session && nextQueryCursor !== null && (
                <div className="p-4 border-t border-slate-800 flex justify-center">
                  <button
                    onClick={() =>
                      runLiveQuerySearch(session, {
                        cursor: nextQueryCursor,
                        append: true,
                      })
                    }
                    disabled={isLoadingQueries}
                    className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    {isLoadingQueries ? 'Loading...' : 'Load Older Queries'}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* BLOCKLISTS & RULES TAB */}
          {activeTab === 'lists' && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Blocklists & Gravity */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      {mode === 'live' ? 'Subscribed Blocklists' : 'Curated Blocklists'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {mode === 'live'
                        ? 'Toggle lists or add URLs, then run Gravity Update'
                        : 'Recommended low-breakage lists for Pi-hole v6'}
                    </p>
                  </div>
                  <button
                    onClick={handleRunGravity}
                    disabled={isUpdatingGravity}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 text-cyan-300 border border-cyan-500/30 transition-colors cursor-pointer"
                  >
                    <DownloadCloud
                      className={`h-3.5 w-3.5 ${isUpdatingGravity ? 'animate-pulse' : ''}`}
                    />
                    {isUpdatingGravity ? 'Updating Gravity...' : 'Update Gravity'}
                  </button>
                </div>

                {gravityOutput && (
                  <div className="rounded-xl border border-cyan-500/30 bg-slate-950 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-cyan-300">
                      <span className="font-semibold">Latest Gravity Output</span>
                      <button
                        onClick={() => setGravityOutput(null)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                    <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {gravityOutput}
                    </pre>
                  </div>
                )}

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
                  <input
                    type="url"
                    value={newListUrl}
                    onChange={(e) => setNewListUrl(e.target.value)}
                    placeholder="Add blocklist URL (https://...)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newListComment}
                      onChange={(e) => setNewListComment(e.target.value)}
                      placeholder="Label / comment (optional)"
                      className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                    />
                    <button
                      onClick={() => handleAddBlocklist(newListUrl, newListComment)}
                      className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add List
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {blocklists.map((list) => (
                    <div
                      key={list.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-medium text-white">{list.name}</h3>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                            {list.category}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-mono text-slate-500 truncate">
                          {list.url}
                        </p>
                        <p className="mt-1.5 text-xs text-slate-400">
                          {list.domains > 0
                            ? `${list.domains.toLocaleString()} domains`
                            : 'Pending Gravity download'}
                        </p>
                      </div>
                      <button
                        onClick={() => handleToggleBlocklist(list)}
                        className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          list.enabled
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        {list.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  ))}
                  {blocklists.length === 0 && (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No blocklists configured yet. Add one above or pick a curated list below.
                    </p>
                  )}
                </div>

                {recommendedUnsubscribedLists.length > 0 && (
                  <div className="border-t border-slate-800 pt-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      1-Click Recommended Lists
                    </h3>
                    {recommendedUnsubscribedLists.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-200">{rec.name}</p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {rec.url}
                          </p>
                        </div>
                        <button
                          onClick={() => handleAddBlocklist(rec.url, rec.name)}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Subscribe
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Custom Allow / Deny Rules */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Custom Allow & Block Rules
                  </h2>
                  <p className="text-xs text-slate-400">
                    Override blocklists for specific websites or devices
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
                  <input
                    type="text"
                    value={quickDomain}
                    onChange={(e) => setQuickDomain(e.target.value)}
                    placeholder="Domain (e.g. tracking.example.com)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                  />
                  <input
                    type="text"
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    placeholder="Optional note (why this rule exists)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleAddRule('allow')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Allow Rule
                    </button>
                    <button
                      onClick={() => handleAddRule('deny')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Block Rule
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {rules.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded ${
                              rule.type === 'allow'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {rule.type}
                          </span>
                          {rule.kind === 'regex' && (
                            <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300">
                              regex
                            </span>
                          )}
                          <span className="font-mono text-xs text-white truncate">
                            {rule.domain}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">{rule.note}</p>
                      </div>
                      <button
                        onClick={() => handleDeleteRule(rule)}
                        aria-label={`Remove ${rule.domain}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {rules.length === 0 && (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No custom allow/block rules yet.
                    </p>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* LOCAL DNS & BACKUP TAB */}
          {activeTab === 'dns' && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Local DNS Records Manager */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-white">Local DNS Records</h2>
                  <p className="text-xs text-slate-400">
                    Map friendly home hostnames (e.g. pihole.lan, nas.lan) to LAN IP addresses
                  </p>
                </div>

                <form
                  onSubmit={handleAddLocalDns}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={newDnsDomain}
                      onChange={(e) => setNewDnsDomain(e.target.value)}
                      placeholder="Hostname (e.g. pihole.lan)"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                    />
                    <input
                      type="text"
                      required
                      value={newDnsIp}
                      onChange={(e) => setNewDnsIp(e.target.value)}
                      placeholder="LAN IP (e.g. 192.168.1.50)"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Local DNS Record
                  </button>
                </form>

                <div className="space-y-2">
                  {localDns.map((record) => (
                    <div
                      key={record.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex items-center gap-3 flex-wrap">
                        <span className="font-mono text-xs text-white font-medium">
                          {record.domain}
                        </span>
                        <span className="text-slate-500 text-xs">→</span>
                        <span className="font-mono text-xs text-cyan-300">
                          {record.ip}
                        </span>
                      </div>
                      <button
                        onClick={() => handleDeleteLocalDns(record)}
                        aria-label={`Delete ${record.domain}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {localDns.length === 0 && (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No Local DNS records configured yet.
                    </p>
                  )}
                </div>
              </div>

              {/* Teleporter Backup & Pi 4 System Info */}
              <div className="space-y-6">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Teleporter Configuration Backup
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Export your live Pi-hole v6 settings, blocklists, Local DNS, and rules as a portable .zip archive.
                      </p>
                    </div>
                    <Archive className="h-5 w-5 text-cyan-400 shrink-0" />
                  </div>

                  <button
                    onClick={handleDownloadTeleporter}
                    disabled={isDownloadingBackup}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 text-cyan-300 border border-cyan-500/30 transition-colors cursor-pointer"
                  >
                    <DownloadCloud className="h-4 w-4" />
                    {isDownloadingBackup
                      ? 'Preparing Teleporter ZIP...'
                      : 'Download Teleporter Backup (.zip)'}
                  </button>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    On the Pi 4, you can also run <code className="text-slate-300">./scripts/backup.sh</code> for scheduled full <code className="text-slate-300">./etc-pihole</code> tarballs with automatic 7-backup retention.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-white">
                    Raspberry Pi 4 & Pi-hole Engine Health
                  </h2>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
                      <p className="text-slate-400">CPU Usage</p>
                      <p className="mt-1 text-base font-mono font-semibold text-white">
                        {telemetry.cpuPercent !== null ? `${telemetry.cpuPercent}%` : '—'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
                      <p className="text-slate-400">Memory Usage</p>
                      <p className="mt-1 text-base font-mono font-semibold text-white">
                        {telemetry.memoryPercent !== null ? `${telemetry.memoryPercent}%` : '—'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
                      <p className="text-slate-400">CPU Temperature</p>
                      <p className="mt-1 text-base font-mono font-semibold text-emerald-300">
                        {telemetry.cpuTempC !== null ? `${telemetry.cpuTempC}°C` : '—'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
                      <p className="text-slate-400">Host Uptime</p>
                      <p className="mt-1 text-base font-mono font-semibold text-cyan-300">
                        {formatUptime(telemetry.uptimeSeconds)}
                      </p>
                    </div>
                  </div>
                  <div className="pt-1 flex flex-wrap gap-2 text-[11px] font-mono text-slate-400">
                    <span className="px-2 py-1 rounded bg-slate-950 border border-slate-800">
                      Core: {telemetry.piholeVersion || 'v6'}
                    </span>
                    <span className="px-2 py-1 rounded bg-slate-950 border border-slate-800">
                      FTL: {telemetry.ftlVersion || 'v6'}
                    </span>
                    <span className="px-2 py-1 rounded bg-slate-950 border border-slate-800">
                      Web: {telemetry.webVersion || 'v6'}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* PI 4 SETUP CHECKLIST TAB */}
          {activeTab === 'setup' && (
            <section className="space-y-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Raspberry Pi 4 (Ubuntu + Docker) Deployment Checklist
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Track your rollout progress directly in this UI (saved locally in your
                    browser).
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-sm font-semibold font-mono text-emerald-300">
                      {completedCount} / {SETUP_STEPS.length} done
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {Math.round((completedCount / SETUP_STEPS.length) * 100)}% complete
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {SETUP_STEPS.map((step) => {
                  const done = Boolean(completedSteps[step.id]);
                  return (
                    <div
                      key={step.id}
                      className={`rounded-2xl border p-5 transition-colors ${
                        done
                          ? 'border-emerald-500/30 bg-emerald-950/15'
                          : 'border-slate-800 bg-slate-900/60'
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        <button
                          onClick={() =>
                            setCompletedSteps((prev) => ({
                              ...prev,
                              [step.id]: !prev[step.id],
                            }))
                          }
                          className={`mt-0.5 h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            done
                              ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                              : 'border-slate-600 hover:border-emerald-400'
                          }`}
                          aria-label={`Toggle ${step.title}`}
                        >
                          {done && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-300">
                              {step.phase}
                            </span>
                            <h3
                              className={`text-sm font-semibold ${
                                done ? 'line-through text-slate-400' : 'text-white'
                              }`}
                            >
                              {step.title}
                            </h3>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                            {step.description}
                          </p>
                          {step.command && (
                            <div className="mt-3 rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <Terminal className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                <code className="text-xs text-slate-200 overflow-x-auto whitespace-nowrap">
                                  {step.command}
                                </code>
                              </div>
                              <button
                                onClick={() => handleCopyCommand(step.id, step.command!)}
                                className="shrink-0 inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                              >
                                {copiedId === step.id ? (
                                  <>
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Connect Live Pi-hole v6 API Modal */}
      {connectOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">
                Connect Live Pi-hole v6 API
              </h3>
              <button
                onClick={() => setConnectOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Enter your <code className="text-slate-200">PIHOLE_PASSWORD</code> from{' '}
              <code className="text-slate-200">.env</code> to authenticate with Pi-hole v6
              via <code className="text-slate-200">/pihole-api/auth</code>.
            </p>
            <form onSubmit={handleConnectLive} className="space-y-3">
              <input
                type="password"
                required
                value={apiPassword}
                onChange={(e) => setApiPassword(e.target.value)}
                placeholder="Pi-hole Admin Password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              {connectError && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                  {connectError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConnectOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Stay in Demo Mode
                </button>
                <button
                  type="submit"
                  disabled={isConnecting}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 cursor-pointer"
                >
                  {isConnecting ? 'Connecting...' : 'Connect'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-medium text-slate-100 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
