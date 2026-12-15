import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2, XCircle } from 'lucide-react';
import {
  BlockedEvent,
  FilterRule,
  RequestType,
  ShieldSettings,
} from '../types/browser';
import {
  checkNetworkRequest,
  cosmeticCssForUrl,
  extractDomain,
} from '../engine/adblockEngine';

interface ShieldLabViewProps {
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  telemetry: BlockedEvent[];
  onAddRule: (raw: string) => void;
  onToggleRule: (ruleId: string) => void;
  onDeleteRule: (ruleId: string) => void;
  onToggleGlobal: (enabled: boolean) => void;
  onToggleCosmetic: (enabled: boolean) => void;
  onToggleSite: (domain: string, enabled: boolean) => void;
  onClearTelemetry: () => void;
}

const REQUEST_TYPES: RequestType[] = [
  'script',
  'xmlhttprequest',
  'image',
  'subdocument',
  'stylesheet',
];

export const ShieldLabView: React.FC<ShieldLabViewProps> = ({
  rules,
  settings,
  disabledSites,
  telemetry,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  onToggleGlobal,
  onToggleCosmetic,
  onToggleSite,
  onClearTelemetry,
}) => {
  const [requestUrl, setRequestUrl] = useState('https://stats.doubleclick.net/pixel.js');
  const [sourceUrl, setSourceUrl] = useState('https://news.rustwire.dev/servo-webrender-2026');
  const [requestType, setRequestType] = useState<RequestType>('script');
  const [rightTab, setRightTab] = useState<'rules' | 'log'>('rules');
  const [newRule, setNewRule] = useState('');
  const [newDomain, setNewDomain] = useState('');

  const result = useMemo(
    () =>
      checkNetworkRequest(
        requestUrl,
        sourceUrl,
        requestType,
        rules,
        settings,
        disabledSites
      ),
    [requestUrl, sourceUrl, requestType, rules, settings, disabledSites]
  );

  const cosmeticCss = useMemo(
    () => cosmeticCssForUrl(sourceUrl, rules, settings, disabledSites),
    [sourceUrl, rules, settings, disabledSites]
  );

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRule.trim();
    if (!trimmed) return;
    onAddRule(trimmed);
    setNewRule('');
  };

  const handleAddException = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractDomain(newDomain.trim());
    if (!cleaned) return;
    onToggleSite(cleaned, false);
    setNewDomain('');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0C0E12]">
      <div className="mx-auto max-w-5xl px-6 py-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Request Matcher + redb State */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-lg border border-[#252A36] bg-[#14171E] p-4 space-y-3.5">
            <h1 className="text-sm font-semibold text-[#F1F4F9]">Rule Tester</h1>

            <div>
              <label className="block text-[11px] text-[#98A2B3] mb-1">Request URL</label>
              <input
                type="text"
                value={requestUrl}
                onChange={(e) => setRequestUrl(e.target.value)}
                className="w-full rounded border border-[#252A36] bg-[#0C0E12] px-2.5 py-1.5 font-mono text-xs text-[#F1F4F9] focus:border-[#D95D39] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] text-[#98A2B3] mb-1">Origin URL</label>
                <input
                  type="text"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  className="w-full rounded border border-[#252A36] bg-[#0C0E12] px-2.5 py-1.5 font-mono text-xs text-[#F1F4F9] focus:border-[#D95D39] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#98A2B3] mb-1">Type</label>
                <select
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value as RequestType)}
                  className="w-full rounded border border-[#252A36] bg-[#0C0E12] px-2 py-1.5 font-mono text-xs text-[#F1F4F9] focus:border-[#D95D39] focus:outline-none cursor-pointer"
                >
                  {REQUEST_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded border border-[#252A36] bg-[#0C0E12] p-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    result.blocked ? 'text-[#DC2626]' : 'text-[#16A34A]'
                  }`}
                >
                  {result.blocked ? (
                    <XCircle className="h-3.5 w-3.5" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {result.blocked ? 'Blocked' : 'Allowed'}
                </span>
                <span className="font-mono text-[11px] text-[#667085] truncate">
                  {result.matchedFilter ?? result.reason}
                </span>
              </div>

              {cosmeticCss && (
                <p className="border-t border-[#1E232E] pt-2 font-mono text-[11px] text-[#98A2B3] break-all">
                  {cosmeticCss}
                </p>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-[#252A36] bg-[#14171E] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#F1F4F9]">redb State</h2>

            <div className="divide-y divide-[#252A36] text-xs">
              <label className="flex items-center justify-between py-2 cursor-pointer">
                <span className="font-mono text-[#D0D6E0]">global_enabled</span>
                <input
                  type="checkbox"
                  checked={settings.globalEnabled}
                  onChange={() => onToggleGlobal(!settings.globalEnabled)}
                  className="h-3.5 w-3.5 accent-[#D95D39] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between py-2 cursor-pointer">
                <span className="font-mono text-[#D0D6E0]">cosmetic_enabled</span>
                <input
                  type="checkbox"
                  checked={settings.cosmeticEnabled}
                  onChange={() => onToggleCosmetic(!settings.cosmeticEnabled)}
                  className="h-3.5 w-3.5 accent-[#D95D39] cursor-pointer"
                />
              </label>
            </div>

            <form onSubmit={handleAddException} className="flex gap-2">
              <input
                type="text"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="Pause domain (e.g. example.org)"
                className="flex-1 min-w-0 rounded border border-[#252A36] bg-[#0C0E12] px-2.5 py-1.5 font-mono text-xs text-[#F1F4F9] placeholder-[#667085] focus:border-[#D95D39] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded border border-[#252A36] bg-[#1A1E28] px-3 py-1.5 text-xs text-[#F1F4F9] hover:border-[#D95D39] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Pause
              </button>
            </form>

            {disabledSites.length > 0 && (
              <div className="divide-y divide-[#1E232E] rounded border border-[#252A36] bg-[#0C0E12] text-xs">
                {disabledSites.map((domain) => (
                  <div key={domain} className="flex items-center justify-between px-3 py-1.5">
                    <span className="font-mono text-[#D97706]">{domain}</span>
                    <button
                      type="button"
                      onClick={() => onToggleSite(domain, true)}
                      className="text-[11px] text-[#98A2B3] hover:text-[#16A34A] cursor-pointer"
                    >
                      Enable
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: Filter Rules / Blocked Log */}
        <section className="lg:col-span-7 rounded-lg border border-[#252A36] bg-[#14171E] p-4">
          <div className="flex items-center justify-between gap-3 border-b border-[#252A36] pb-3">
            <div className="flex items-center gap-1 rounded bg-[#0C0E12] p-0.5 border border-[#252A36]">
              <button
                type="button"
                onClick={() => setRightTab('rules')}
                className={`rounded px-3 py-1 text-xs font-medium cursor-pointer ${
                  rightTab === 'rules' ? 'bg-[#1A1E28] text-[#F1F4F9]' : 'text-[#98A2B3]'
                }`}
              >
                Filter Rules ({rules.filter((r) => r.enabled).length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('log')}
                className={`rounded px-3 py-1 text-xs font-medium cursor-pointer ${
                  rightTab === 'log' ? 'bg-[#1A1E28] text-[#F1F4F9]' : 'text-[#98A2B3]'
                }`}
              >
                Telemetry ({telemetry.length})
              </button>
            </div>

            {rightTab === 'log' && telemetry.length > 0 && (
              <button
                type="button"
                onClick={onClearTelemetry}
                className="text-xs text-[#98A2B3] hover:text-[#F1F4F9] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {rightTab === 'rules' ? (
            <div className="mt-3.5 space-y-3">
              <form onSubmit={handleAddRule} className="flex gap-2">
                <input
                  type="text"
                  value={newRule}
                  onChange={(e) => setNewRule(e.target.value)}
                  placeholder="||tracker.com^ or domain.org##.ad-banner"
                  className="flex-1 min-w-0 rounded border border-[#252A36] bg-[#0C0E12] px-2.5 py-1.5 font-mono text-xs text-[#F1F4F9] placeholder-[#667085] focus:border-[#D95D39] focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1 rounded bg-[#D95D39] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#E56C48] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </form>

              <div className="max-h-[420px] overflow-y-auto rounded border border-[#252A36] bg-[#0C0E12] divide-y divide-[#1E232E]">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => onToggleRule(rule.id)}
                        className="h-3.5 w-3.5 accent-[#D95D39] cursor-pointer"
                      />
                      <span
                        className={`font-mono truncate ${
                          rule.enabled ? 'text-[#F1F4F9]' : 'text-[#667085] line-through'
                        }`}
                      >
                        {rule.raw}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      aria-label={`Remove ${rule.raw}`}
                      className="p-1 text-[#667085] hover:text-[#DC2626] shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-3.5 max-h-[460px] overflow-y-auto rounded border border-[#252A36] bg-[#0C0E12] divide-y divide-[#1E232E]">
              {telemetry.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-[#667085]">
                  No requests captured yet.
                </p>
              ) : (
                telemetry.map((ev) => (
                  <div key={ev.id} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono text-[#F1F4F9] break-all">{ev.requestUrl}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#667085]">
                        {ev.timestamp} · {ev.requestType} · {ev.matchedFilter ?? ev.sourceDomain}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-[11px] shrink-0 ${
                        ev.action === 'blocked' ? 'text-[#DC2626]' : 'text-[#16A34A]'
                      }`}
                    >
                      {ev.action === 'blocked' ? 'Blocked' : 'Allowed'}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
