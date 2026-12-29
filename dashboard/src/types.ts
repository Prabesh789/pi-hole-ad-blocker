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
  type: 'A' | 'AAAA' | 'HTTPS' | 'SVCB';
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
}

export interface CustomRule {
  id: string;
  domain: string;
  type: 'allow' | 'deny';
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
