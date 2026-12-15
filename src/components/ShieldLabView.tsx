import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  BlockedEvent,
  FilterRule,
  RequestType,
  ShieldSettings,
  Workspace,
} from '../types/browser';
import {
  checkNetworkRequest,
  classifyRuleKind,
  cosmeticCssForUrl,
  extractDomain,
} from '../engine/adblockEngine';

interface ShieldLabViewProps {
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  telemetry: BlockedEvent[];
  workspaces: Workspace[];
  onAddRule: (raw: string) => void;
  onToggleRule: (ruleId: string) => void;
  onDeleteRule: (ruleId: string) => void;
  onRefreshLists: () => void;
  onToggleGlobal: (enabled: boolean) => void;
  onToggleCosmetic: (enabled: boolean) => void;
  onToggleSite: (domain: string, enabled: boolean) => void;
  onClearTelemetry: () => void;
  onEmitTestEvent: (event: Omit<BlockedEvent, 'id' | 'timestamp'>) => void;
  onClearWorkspaceCookies: (workspaceId: string) => void;
  onResetDefaults: () => void;
}

const REQUEST_TYPES: RequestType[] = [
  'script',
  'xmlhttprequest',
  'image',
  'subdocument',
  'stylesheet',
  'beacon',
];

const TEST_PRESETS: {
  label: string;
  requestUrl: string;
  sourceUrl: string;
  type: RequestType;
}[] = [
  {
    label: 'DoubleClick Script',
    requestUrl: 'https://stats.doubleclick.net/pixel.js',
    sourceUrl: 'https://news.rustwire.dev/servo-webrender-2026',
    type: 'script',
  },
  {
    label: 'GA4 XHR Beacon',
    requestUrl: 'https://www.google-analytics.com/g/collect?v=2',
    sourceUrl: 'https://benchmarks.webrender.io/frame-pacing',
    type: 'xmlhttprequest',
  },
  {
    label: 'First-Party CSS',
    requestUrl: 'https://docs.servo.org/styles/docs.css',
    sourceUrl: 'https://docs.servo.org/architecture',
    type: 'stylesheet',
  },
  {
    label: 'Fingerprint Script',
    requestUrl: 'https://fingerprint.trackers.io/fp.min.js',
    sourceUrl: 'https://shop.coppercraft.io/monolith-75',
    type: 'script',
  },
];

export const ShieldLabView: React.FC<ShieldLabViewProps> = ({
  rules,
  settings,
  disabledSites,
  telemetry,
  workspaces,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  onRefreshLists,
  onToggleGlobal,
  onToggleCosmetic,
  onToggleSite,
  onClearTelemetry,
  onEmitTestEvent,
  onClearWorkspaceCookies,
  onResetDefaults,
}) => {
  // Interactive Rule Tester state
  const [testRequestUrl, setTestRequestUrl] = useState(
    'https://stats.doubleclick.net/pixel.js'
  );
  const [testSourceUrl, setTestSourceUrl] = useState(
    'https://news.rustwire.dev/servo-webrender-2026'
  );
  const [testRequestType, setTestRequestType] = useState<RequestType>('script');

  // Filter Rule Editor state
  const [ruleFilterTab, setRuleFilterTab] = useState<'all' | 'network' | 'cosmetic' | 'custom'>('all');
  const [ruleSearch, setRuleSearch] = useState('');
  const [newRuleInput, setNewRuleInput] = useState('');

  // Telemetry state
  const [telemetryFilter, setTelemetryFilter] = useState<'all' | 'blocked' | 'allowed'>('all');
  const [telemetrySearch, setTelemetrySearch] = useState('');

  // Site exception input
  const [newExceptionDomain, setNewExceptionDomain] = useState('');
  const [syncingLists, setSyncingLists] = useState(false);

  const testResult = useMemo(
    () =>
      checkNetworkRequest(
        testRequestUrl,
        testSourceUrl,
        testRequestType,
        rules,
        settings,
        disabledSites
      ),
    [testRequestUrl, testSourceUrl, testRequestType, rules, settings, disabledSites]
  );

  const testCosmeticCss = useMemo(
    () => cosmeticCssForUrl(testSourceUrl, rules, settings, disabledSites),
    [testSourceUrl, rules, settings, disabledSites]
  );

  const filteredRules = useMemo(() => {
    return rules.filter((r) => {
      if (ruleFilterTab === 'network' && r.kind !== 'network') return false;
      if (ruleFilterTab === 'cosmetic' && r.kind !== 'cosmetic') return false;
      if (ruleFilterTab === 'custom' && r.listName !== 'Custom') return false;
      if (
        ruleSearch.trim() &&
        !r.raw.toLowerCase().includes(ruleSearch.trim().toLowerCase()) &&
        !r.listName.toLowerCase().includes(ruleSearch.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [rules, ruleFilterTab, ruleSearch]);

  const filteredTelemetry = useMemo(() => {
    return telemetry.filter((ev) => {
      if (telemetryFilter === 'blocked' && ev.action !== 'blocked') return false;
      if (telemetryFilter === 'allowed' && ev.action !== 'allowed') return false;
      if (telemetrySearch.trim()) {
        const q = telemetrySearch.trim().toLowerCase();
        return (
          ev.requestUrl.toLowerCase().includes(q) ||
          ev.sourceDomain.toLowerCase().includes(q) ||
          (ev.matchedFilter?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [telemetry, telemetryFilter, telemetrySearch]);

  const activeRuleCount = rules.filter((r) => r.enabled).length;
  const cosmeticRuleCount = rules.filter((r) => r.enabled && r.kind === 'cosmetic').length;
  const totalBlockedCount = telemetry.filter((t) => t.action === 'blocked').length;

  const handleAddRuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRuleInput.trim();
    if (!trimmed) return;
    onAddRule(trimmed);
    setNewRuleInput('');
  };

  const handleAddExceptionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractDomain(newExceptionDomain.trim());
    if (!cleaned) return;
    onToggleSite(cleaned, false);
    setNewExceptionDomain('');
  };

  const handleSyncLists = () => {
    setSyncingLists(true);
    setTimeout(() => {
      onRefreshLists();
      setSyncingLists(false);
    }, 280);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0C0E12]">
      <div className="mx-auto max-w-[1360px] px-6 py-7 space-y-7">
        {/* Page Header + KPI Summary Strip */}
        <div className="flex flex-col gap-5 border-b border-[#252A36] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-balance text-2xl font-semibold tracking-tight text-[#F1F4F9]">
              Privacy Shield Lab
            </h1>
            <p className="mt-1.5 text-sm text-[#98A2B3]">
              Test pre-fetch network matching, inspect Stylo cosmetic CSS generation, edit EasyList rules, and inspect persisted redb state.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs">
            <div>
              <p className="text-[#667085]">Active Rules</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[#F1F4F9] tabular-nums">
                {activeRuleCount}
                <span className="text-xs font-normal text-[#667085]"> / {rules.length}</span>
              </p>
            </div>
            <div className="h-7 w-px bg-[#252A36]" />
            <div>
              <p className="text-[#667085]">Cosmetic Rules</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[#F1F4F9] tabular-nums">
                {cosmeticRuleCount}
              </p>
            </div>
            <div className="h-7 w-px bg-[#252A36]" />
            <div>
              <p className="text-[#667085]">Site Exceptions</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[#D97706] tabular-nums">
                {disabledSites.length}
              </p>
            </div>
            <div className="h-7 w-px bg-[#252A36]" />
            <div>
              <p className="text-[#667085]">Session Blocked</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[#16A34A] tabular-nums">
                {totalBlockedCount}
              </p>
            </div>
          </div>
        </div>

        {/* Row 1: Interactive Request Simulator + Filter Rule Editor */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 5 cols: should_block_request() Interactive Tester */}
          <section className="xl:col-span-5 rounded-lg border border-[#252A36] bg-[#14171E] p-5">
            <div className="flex items-center justify-between gap-3 border-b border-[#252A36] pb-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#F1F4F9]">
                  Pre-Fetch Request Matcher
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-[#667085]">
                  PrivacyShield::should_block_request()
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onEmitTestEvent({
                    tabId: 0,
                    workspaceId: 'shield-lab',
                    requestUrl: testRequestUrl,
                    sourceDomain: extractDomain(testSourceUrl),
                    requestType: testRequestType,
                    matchedFilter: testResult.matchedFilter,
                    action: testResult.blocked ? 'blocked' : 'allowed',
                    reason: testResult.reason,
                  })
                }
                className="flex items-center gap-1.5 rounded-md bg-[#D95D39] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#E56C48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="h-3 w-3" />
                <span>Emit Event</span>
              </button>
            </div>

            {/* Quick Test Presets */}
            <div className="mt-3.5 flex flex-wrap gap-1.5">
              {TEST_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setTestRequestUrl(preset.requestUrl);
                    setTestSourceUrl(preset.sourceUrl);
                    setTestRequestType(preset.type);
                  }}
                  className="rounded-md border border-[#252A36] bg-[#1A1E28] px-2.5 py-1 text-[11px] text-[#98A2B3] hover:border-[#3A4256] hover:text-[#F1F4F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Inputs */}
            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#98A2B3] mb-1.5">
                  Request URL
                </label>
                <input
                  type="text"
                  value={testRequestUrl}
                  onChange={(e) => setTestRequestUrl(e.target.value)}
                  className="w-full rounded-md border border-[#252A36] bg-[#0C0E12] px-3 py-2 font-mono text-xs text-[#F1F4F9] focus:border-[#D95D39] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#98A2B3] mb-1.5">
                    Source Origin URL
                  </label>
                  <input
                    type="text"
                    value={testSourceUrl}
                    onChange={(e) => setTestSourceUrl(e.target.value)}
                    className="w-full rounded-md border border-[#252A36] bg-[#0C0E12] px-3 py-2 font-mono text-xs text-[#F1F4F9] focus:border-[#D95D39] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#98A2B3] mb-1.5">
                    Resource Type
                  </label>
                  <select
                    value={testRequestType}
                    onChange={(e) => setTestRequestType(e.target.value as RequestType)}
                    className="w-full rounded-md border border-[#252A36] bg-[#0C0E12] px-2.5 py-2 font-mono text-xs text-[#F1F4F9] focus:border-[#D95D39] focus:outline-none cursor-pointer"
                  >
                    {REQUEST_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Evaluation Verdict Output */}
            <div className="mt-5 rounded-md border border-[#252A36] bg-[#0C0E12] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {testResult.blocked ? (
                    <XCircle className="h-4 w-4 text-[#DC2626]" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                  )}
                  <span
                    className={`text-sm font-semibold ${
                      testResult.blocked ? 'text-[#DC2626]' : 'text-[#16A34A]'
                    }`}
                  >
                    {testResult.blocked ? 'Blocked Pre-Fetch' : 'Allowed Through'}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#667085]">
                  {testResult.reason}
                </span>
              </div>

              <div className="mt-3 space-y-1.5 border-t border-[#1E232E] pt-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#98A2B3]">Matched Filter</span>
                  <span className="font-mono text-[#F1F4F9] truncate">
                    {testResult.matchedFilter ?? 'None'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#98A2B3]">Source Domain</span>
                  <span className="font-mono text-[#D0D6E0]">
                    {extractDomain(testSourceUrl)}
                  </span>
                </div>
              </div>

              <div className="mt-3 border-t border-[#1E232E] pt-3">
                <p className="text-[11px] font-medium text-[#98A2B3] mb-1.5">
                  Stylo Cosmetic CSS Output (cosmetic_css_for)
                </p>
                <pre className="overflow-x-auto rounded bg-[#14171E] p-2.5 font-mono text-[11px] text-[#D0D6E0]">
                  {testCosmeticCss ?? 'None (no active cosmetic rules for this domain)'}
                </pre>
              </div>
            </div>
          </section>

          {/* Right 7 cols: Live Filter List Editor */}
          <section className="xl:col-span-7 rounded-lg border border-[#252A36] bg-[#14171E] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#252A36] pb-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#F1F4F9]">
                  Filter Ruleset Engine
                </h2>
                <p className="mt-0.5 text-xs text-[#667085]">
                  EasyList · EasyPrivacy · Stylo Cosmetic · Last sync {settings.lastFilterSync}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSyncLists}
                  className="flex items-center gap-1.5 rounded-md border border-[#252A36] bg-[#1A1E28] px-3 py-1.5 text-xs font-medium text-[#F1F4F9] hover:border-[#3A4256] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingLists ? 'animate-spin' : ''}`} />
                  <span>{syncingLists ? 'Syncing...' : 'Refresh Lists'}</span>
                </button>
              </div>
            </div>

            {/* Add New Rule Bar */}
            <form onSubmit={handleAddRuleSubmit} className="mt-4 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newRuleInput}
                onChange={(e) => setNewRuleInput(e.target.value)}
                placeholder="Add rule: ||tracker.example.com^ or example.org##.ad-banner"
                className="flex-1 min-w-0 rounded-md border border-[#252A36] bg-[#0C0E12] px-3 py-2 font-mono text-xs text-[#F1F4F9] placeholder-[#667085] focus:border-[#D95D39] focus:outline-none"
              />
              <button
                type="submit"
                className="flex items-center justify-center gap-1.5 rounded-md bg-[#D95D39] px-4 py-2 text-xs font-medium text-white hover:bg-[#E56C48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Rule</span>
              </button>
            </form>

            {/* Filter Controls Row */}
            <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1 rounded-md bg-[#0C0E12] p-1 border border-[#252A36] self-start">
                {(['all', 'network', 'cosmetic', 'custom'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setRuleFilterTab(tab)}
                    className={`rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      ruleFilterTab === tab
                        ? 'bg-[#1A1E28] text-[#F1F4F9]'
                        : 'text-[#98A2B3] hover:text-[#F1F4F9]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#667085]" />
                <input
                  type="text"
                  value={ruleSearch}
                  onChange={(e) => setRuleSearch(e.target.value)}
                  placeholder="Filter rules..."
                  className="w-full rounded-md border border-[#252A36] bg-[#0C0E12] py-1.5 pl-8 pr-3 text-xs text-[#F1F4F9] placeholder-[#667085] focus:border-[#D95D39] focus:outline-none"
                />
              </div>
            </div>

            {/* Rules Table */}
            <div className="mt-4 max-h-[300px] overflow-y-auto rounded-md border border-[#252A36] bg-[#0C0E12] divide-y divide-[#1E232E]">
              {filteredRules.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[#667085]">
                  No filter rules match your current filter. Add a custom rule above or clear the search input.
                </div>
              ) : (
                filteredRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[#14171E] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => onToggleRule(rule.id)}
                        aria-label={`Toggle rule ${rule.raw}`}
                        className="h-3.5 w-3.5 rounded accent-[#D95D39] cursor-pointer"
                      />
                      <div className="min-w-0">
                        <p
                          className={`font-mono text-xs truncate ${
                            rule.enabled ? 'text-[#F1F4F9]' : 'text-[#667085] line-through'
                          }`}
                        >
                          {rule.raw}
                        </p>
                        <p className="text-[11px] text-[#667085]">
                          {rule.listName} · {classifyRuleKind(rule.raw)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      title="Remove rule"
                      aria-label={`Remove rule ${rule.raw}`}
                      className="rounded p-1 text-[#667085] hover:bg-[#212633] hover:text-[#DC2626] transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Row 2: redb Local Store Inspector + crossbeam-channel Telemetry Stream */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 5 cols: redb Tables & Isolated Workspace CookieJars */}
          <section className="xl:col-span-5 rounded-lg border border-[#252A36] bg-[#14171E] p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-[#252A36] pb-3.5">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#D95D39]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F1F4F9]">
                    redb Store & CookieJars
                  </h2>
                  <p className="text-[11px] text-[#667085]">
                    Persisted locally across reloads
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onResetDefaults}
                className="text-xs text-[#98A2B3] hover:text-[#D95D39] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reset Defaults
              </button>
            </div>

            {/* SETTINGS_TABLE */}
            <div>
              <p className="font-mono text-[11px] text-[#98A2B3] mb-2">
                TableDefinition: settings
              </p>
              <div className="divide-y divide-[#1E232E] rounded-md border border-[#252A36] bg-[#0C0E12] text-xs">
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="font-mono text-[#D0D6E0]">global_enabled</span>
                  <button
                    type="button"
                    onClick={() => onToggleGlobal(!settings.globalEnabled)}
                    className={`font-mono font-medium cursor-pointer ${
                      settings.globalEnabled ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {String(settings.globalEnabled)}
                  </button>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="font-mono text-[#D0D6E0]">cosmetic_enabled</span>
                  <button
                    type="button"
                    onClick={() => onToggleCosmetic(!settings.cosmeticEnabled)}
                    className={`font-mono font-medium cursor-pointer ${
                      settings.cosmeticEnabled ? 'text-[#16A34A]' : 'text-[#D97706]'
                    }`}
                  >
                    {String(settings.cosmeticEnabled)}
                  </button>
                </div>
              </div>
            </div>

            {/* DISABLED_SITES_TABLE */}
            <div>
              <p className="font-mono text-[11px] text-[#98A2B3] mb-2">
                TableDefinition: disabled_sites
              </p>
              <form onSubmit={handleAddExceptionSubmit} className="mb-2.5 flex gap-2">
                <input
                  type="text"
                  value={newExceptionDomain}
                  onChange={(e) => setNewExceptionDomain(e.target.value)}
                  placeholder="Add domain exception (e.g. example.org)"
                  className="flex-1 min-w-0 rounded-md border border-[#252A36] bg-[#0C0E12] px-3 py-1.5 font-mono text-xs text-[#F1F4F9] placeholder-[#667085] focus:border-[#D95D39] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-md border border-[#252A36] bg-[#1A1E28] px-3 py-1.5 text-xs font-medium text-[#F1F4F9] hover:border-[#D95D39] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Pause Site
                </button>
              </form>

              <div className="rounded-md border border-[#252A36] bg-[#0C0E12] divide-y divide-[#1E232E] text-xs">
                {disabledSites.length === 0 ? (
                  <p className="px-3.5 py-3 text-[#667085]">
                    No site exceptions stored — Shield protects all domains.
                  </p>
                ) : (
                  disabledSites.map((domain) => (
                    <div
                      key={domain}
                      className="flex items-center justify-between px-3.5 py-2"
                    >
                      <span className="font-mono text-[#D97706]">{domain}</span>
                      <button
                        type="button"
                        onClick={() => onToggleSite(domain, true)}
                        className="text-xs text-[#98A2B3] hover:text-[#16A34A] transition-colors cursor-pointer"
                      >
                        Re-enable Shield
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Isolated Workspace CookieJars */}
            <div>
              <p className="font-mono text-[11px] text-[#98A2B3] mb-2">
                Servo Net · Isolated Workspace CookieJars
              </p>
              <div className="space-y-2">
                {workspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className="rounded-md border border-[#252A36] bg-[#0C0E12] px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#F1F4F9]">
                        {ws.name} Workspace
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-[11px] text-[#667085] tabular-nums">
                          {ws.cookies.length} {ws.cookies.length === 1 ? 'cookie' : 'cookies'}
                        </span>
                        {ws.cookies.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onClearWorkspaceCookies(ws.id)}
                            className="text-[11px] text-[#98A2B3] hover:text-[#DC2626] transition-colors cursor-pointer"
                          >
                            Clear Jar
                          </button>
                        )}
                      </div>
                    </div>
                    {ws.cookies.length > 0 && (
                      <div className="mt-2 space-y-1 border-t border-[#1E232E] pt-2">
                        {ws.cookies.map((cookie) => (
                          <div
                            key={`${ws.id}-${cookie.name}`}
                            className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#98A2B3]"
                          >
                            <span className="truncate">
                              {cookie.name}@{cookie.domain}
                            </span>
                            <span className="text-[#667085] shrink-0">
                              SameSite={cookie.sameSite}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Right 7 cols: crossbeam-channel Real-Time Telemetry Log */}
          <section className="xl:col-span-7 rounded-lg border border-[#252A36] bg-[#14171E] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#252A36] pb-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#F1F4F9]">
                  Telemetry Channel Stream
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-[#667085]">
                  crossbeam_channel::Receiver&lt;BlockedEvent&gt; · {telemetry.length} captured events
                </p>
              </div>

              <button
                type="button"
                onClick={onClearTelemetry}
                disabled={telemetry.length === 0}
                className="rounded-md border border-[#252A36] bg-[#1A1E28] px-3 py-1.5 text-xs font-medium text-[#98A2B3] hover:border-[#3A4256] hover:text-[#F1F4F9] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                Clear Stream
              </button>
            </div>

            <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1 rounded-md bg-[#0C0E12] p-1 border border-[#252A36] self-start">
                {(['all', 'blocked', 'allowed'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setTelemetryFilter(status)}
                    className={`rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      telemetryFilter === status
                        ? 'bg-[#1A1E28] text-[#F1F4F9]'
                        : 'text-[#98A2B3] hover:text-[#F1F4F9]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#667085]" />
                <input
                  type="text"
                  value={telemetrySearch}
                  onChange={(e) => setTelemetrySearch(e.target.value)}
                  placeholder="Search URL, origin, or rule..."
                  className="w-full rounded-md border border-[#252A36] bg-[#0C0E12] py-1.5 pl-8 pr-3 text-xs text-[#F1F4F9] placeholder-[#667085] focus:border-[#D95D39] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 max-h-[420px] overflow-y-auto rounded-md border border-[#252A36] bg-[#0C0E12]">
              {filteredTelemetry.length === 0 ? (
                <div className="px-4 py-12 text-center text-xs text-[#667085]">
                  No telemetry events captured yet. Navigate tabs in Browser mode or click Emit Event in the matcher.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#14171E] border-b border-[#252A36] text-[#98A2B3]">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Time</th>
                      <th className="px-3 py-2.5 font-medium">Action</th>
                      <th className="px-3 py-2.5 font-medium">Type</th>
                      <th className="px-3 py-2.5 font-medium">Request & Rule</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E232E]">
                    {filteredTelemetry.map((ev) => (
                      <tr key={ev.id} className="hover:bg-[#14171E]/80 transition-colors">
                        <td className="px-3 py-2.5 font-mono text-[11px] text-[#667085] tabular-nums whitespace-nowrap align-top">
                          {ev.timestamp}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap align-top">
                          <span
                            className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium ${
                              ev.action === 'blocked' ? 'text-[#DC2626]' : 'text-[#16A34A]'
                            }`}
                          >
                            {ev.action === 'blocked' ? (
                              <ShieldCheck className="h-3 w-3" />
                            ) : (
                              <ShieldAlert className="h-3 w-3" />
                            )}
                            {ev.action === 'blocked' ? 'Blocked' : 'Allowed'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-[#98A2B3] whitespace-nowrap align-top">
                          {ev.requestType}
                        </td>
                        <td className="px-3 py-2.5 min-w-0">
                          <p className="font-mono text-xs text-[#F1F4F9] break-all">
                            {ev.requestUrl}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[#667085]">
                            Origin: {ev.sourceDomain}
                            {ev.matchedFilter ? ` · Rule: ${ev.matchedFilter}` : ''}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
