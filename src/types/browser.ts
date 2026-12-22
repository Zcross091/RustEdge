export type AppView = 'browser' | 'shield-lab' | 'rust-workspace';

export type RequestType =
  | 'script'
  | 'image'
  | 'xmlhttprequest'
  | 'subdocument'
  | 'stylesheet'
  | 'beacon';

export interface FilterRule {
  id: string;
  raw: string;
  listName: 'EasyList' | 'EasyPrivacy' | 'RustEdge' | 'Custom';
  enabled: boolean;
  kind: 'network' | 'cosmetic';
}

export interface ShieldSettings {
  globalEnabled: boolean;
  cosmeticEnabled: boolean;
  lastFilterSync: string;
}

export interface BlockedEvent {
  id: string;
  timestamp: string;
  tabId: number;
  workspaceId: string;
  requestUrl: string;
  sourceUrl: string;
  sourceDomain: string;
  requestType: RequestType;
  matchedFilter: string | null;
  action: 'blocked' | 'allowed';
  reason: 'rule_match' | 'shield_global_off' | 'site_exception' | 'clean_asset';
}

export interface ResourceManifestItem {
  url: string;
  type: RequestType;
  label: string;
  sizeKb: number;
}

export interface CosmeticAdSlot {
  id: string;
  selector: string;
  label: string;
  headline: string;
  sponsor: string;
  placement: 'banner' | 'inline' | 'sidebar';
}

export interface BrowserTab {
  id: number;
  title: string;
  url: string;
  history: string[];
  historyIndex: number;
  parentId?: number;
  collapsed?: boolean;
  readerMode: boolean;
  lastEvaluatedAt: number;
}

export interface WorkspaceCookie {
  name: string;
  domain: string;
  value: string;
  sameSite: 'Strict' | 'Lax' | 'None';
  httpOnly: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  accent: string;
  tabs: BrowserTab[];
  activeTabId: number;
  splitTabId: number | null;
  splitRatio: number;
  cookies: WorkspaceCookie[];
}

export interface RoadmapMilestone {
  id: string;
  phase: string;
  title: string;
  summary: string;
  completed: boolean;
}

export interface UnitTestResult {
  name: string;
  passed: boolean;
  durationMs: number;
  detail: string;
}
