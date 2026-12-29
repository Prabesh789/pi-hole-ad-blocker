export type TabId = 'overview' | 'queries' | 'lists' | 'setup';

export interface SummaryStats {
  totalQueries: number;
  queriesBlocked: number;
  percentBlocked: number;
  activeClients: number;
  domainsOnBlocklist: number;
  blockingEnabled: boolean;
  pauseRemainingSeconds: number | null;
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
  type: string;
  status: 'blocked' | 'allowed' | 'cached';
  replyMs: number;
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
  history: HourlyTrafficPoint[];
  topBlocked: RankedItem[];
  topClients: RankedItem[];
  queries: QueryEntry[];
  rules: CustomRule[];
  blocklists: BlocklistEntry[];
}
