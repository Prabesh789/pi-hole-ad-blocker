export type TabId = 'overview' | 'queries' | 'lists' | 'dns' | 'setup';

export interface PiholeSession {
  sid: string;
  csrf?: string;
}

export interface SummaryStats {
  totalQueries: number;
  queriesBlocked: number;
  percentBlocked: number;
  activeClients: number;
  domainsOnBlocklist: number;
  blockingEnabled: boolean;
  pauseRemainingSeconds: number | null;
}

export interface SystemTelemetry {
  uptimeSeconds: number;
  cpuPercent: number | null;
  memoryPercent: number | null;
  cpuTempC: number | null;
  loadAvg: number[];
  piholeVersion?: string;
  ftlVersion?: string;
  webVersion?: string;
}

export interface UpstreamStat {
  id: string;
  name: string;
  ip: string;
  count: number;
  percent: number;
  responseMs: number | null;
}

export interface QueryTypeStat {
  type: string;
  count: number;
  percent: number;
}

export interface LocalDnsRecord {
  id: string;
  ip: string;
  domain: string;
}

export interface HourlyTrafficPoint {
  hour: string;
  allowed: number;
  blocked: number;
}

export interface QueryEntry {
  id: string;
  timestamp: string;
  domain: string;
  client: string;
  clientIp?: string;
  type: string;
  status: 'blocked' | 'allowed' | 'cached';
  replyMs: number;
}

export interface QueryFilterParams {
  domain?: string;
  client?: string;
  length?: number;
  cursor?: number;
}

export interface QueryLogResult {
  queries: QueryEntry[];
  totalRecords: number;
  nextCursor: number | null;
}

export interface RankedItem {
  name: string;
  sublabel?: string;
  count: number;
}

export interface BlocklistEntry {
  id: string;
  name: string;
  url: string;
  category: string;
  domains: number;
  enabled: boolean;
  listType?: 'block' | 'allow';
  isLive?: boolean;
}

export interface CustomRule {
  id: string;
  domain: string;
  type: 'allow' | 'deny';
  kind?: 'exact' | 'regex';
  note: string;
  createdAt: string;
}

export interface SetupStep {
  id: string;
  phase: string;
  title: string;
  description: string;
  command?: string;
}

export interface LiveDashboardSnapshot {
  stats: SummaryStats;
  telemetry: SystemTelemetry;
  upstreams: UpstreamStat[];
  queryTypes: QueryTypeStat[];
  history: HourlyTrafficPoint[];
  topBlocked: RankedItem[];
  topClients: RankedItem[];
  queries: QueryEntry[];
  totalQueriesAvailable: number;
  nextQueryCursor: number | null;
  rules: CustomRule[];
  blocklists: BlocklistEntry[];
  localDns: LocalDnsRecord[];
}
