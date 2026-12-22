import React, { useEffect, useMemo, useState } from 'react';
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
import { checkRequestViaEngine, EngineCheckResult } from '../engine/engineClient';

interface ShieldLabViewProps {
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  telemetry: BlockedEvent[];
  engineBaseUrl: string | null;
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
  engineBaseUrl,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  onToggleGlobal,
  onToggleCosmetic,
  onToggleSite,
  onClearTelemetry,
}) => {
  const [requestUrl, setRequestUrl] = useState('https://stats.doubleclick.net/pixel.js');
  const [sourceUrl, setSourceUrl] = useState('https://www.rust-lang.org/');
  const [requestType, setRequestType] = useState<RequestType>('script');
  const [rightTab, setRightTab] = useState<'rules' | 'log'>('rules');
  const [newRule, setNewRule] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [engineResult, setEngineResult] = useState<EngineCheckResult | null>(null);

  const localResult = useMemo(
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

  useEffect(() => {
    if (!engineBaseUrl) {
      setEngineResult(null);
      return;
    }
    let cancelled = false;
    checkRequestViaEngine(engineBaseUrl, requestUrl, sourceUrl, requestType).then(
      (response) => {
        if (!cancelled) setEngineResult(response);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [engineBaseUrl, requestUrl, sourceUrl, requestType, rules, settings, disabledSites]);

  const result = engineBaseUrl && engineResult ? engineResult : localResult;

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
    <div className="flex-1 overflow-y-auto bg-[#242424] p-1.5">
      <div className="min-h-full rounded-[10px] border border-[#3A3A3A] bg-[#191919]">
      <div className="mx-auto max-w-5xl px-6 py-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Request Matcher + redb State */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-xl border border-[#3A3A3A] bg-[#2B2B2B] p-4 space-y-3.5">
            <h1 className="text-sm font-semibold text-white">Rule Tester</h1>

            <div>
              <label className="block text-[11px] text-[#C5C5C5] mb-1">Request URL</label>
              <input
                type="text"
                value={requestUrl}
                onChange={(e) => setRequestUrl(e.target.value)}
                className="w-full rounded-md border border-[#3A3A3A] bg-[#1B1B1B] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#4CC2FF] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] text-[#C5C5C5] mb-1">Origin URL</label>
                <input
                  type="text"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  className="w-full rounded-md border border-[#3A3A3A] bg-[#1B1B1B] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#4CC2FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#C5C5C5] mb-1">Type</label>
                <select
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value as RequestType)}
                  className="w-full rounded-md border border-[#3A3A3A] bg-[#1B1B1B] px-2 py-1.5 font-mono text-xs text-white focus:border-[#4CC2FF] focus:outline-none cursor-pointer"
                >
                  {REQUEST_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-lg border border-white/8 bg-[#1B1B1B] p-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    result.blocked ? 'text-[#FF99A4]' : 'text-[#3CCB7F]'
                  }`}
                >
                  {result.blocked ? (
                    <XCircle className="h-3.5 w-3.5" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {result.blocked ? 'Blocked' : 'Allowed'}
                </span>
                <span className="font-mono text-[11px] text-[#8E8E8E] truncate">
                  {result.matchedFilter ?? result.reason}
                </span>
              </div>
              <p className="font-mono text-[10px] text-[#8E8E8E]">
                {engineBaseUrl && engineResult
                  ? 'Evaluated live by rustedge-engine (adblock-rust)'
                  : 'engine offline — local rule mirror'}
              </p>

              {cosmeticCss && (
                <p className="border-t border-white/8 pt-2 font-mono text-[11px] text-[#C5C5C5] break-all">
                  {cosmeticCss}
                </p>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-[#3A3A3A] bg-[#2B2B2B] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white">redb State</h2>

            <div className="divide-y divide-white/6 text-xs">
              <label className="flex items-center justify-between py-2 cursor-pointer">
                <span className="font-mono text-[#E6E6E6]">global_enabled</span>
                <input
                  type="checkbox"
                  checked={settings.globalEnabled}
                  onChange={() => onToggleGlobal(!settings.globalEnabled)}
                  className="h-3.5 w-3.5 accent-[#0078D4] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between py-2 cursor-pointer">
                <span className="font-mono text-[#E6E6E6]">cosmetic_enabled</span>
                <input
                  type="checkbox"
                  checked={settings.cosmeticEnabled}
                  onChange={() => onToggleCosmetic(!settings.cosmeticEnabled)}
                  className="h-3.5 w-3.5 accent-[#0078D4] cursor-pointer"
                />
              </label>
            </div>

            <form onSubmit={handleAddException} className="flex gap-2">
              <input
                type="text"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="Pause domain (e.g. example.org)"
                className="flex-1 min-w-0 rounded-md border border-[#3A3A3A] bg-[#1B1B1B] px-2.5 py-1.5 font-mono text-xs text-white placeholder-[#8E8E8E] focus:border-[#4CC2FF] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-md border border-white/10 bg-[#383838] px-3 py-1.5 text-xs text-white hover:bg-[#444444] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Pause
              </button>
            </form>

            {disabledSites.length > 0 && (
              <div className="divide-y divide-white/6 rounded-lg border border-white/8 bg-[#1B1B1B] text-xs">
                {disabledSites.map((domain) => (
                  <div key={domain} className="flex items-center justify-between px-3 py-1.5">
                    <span className="font-mono text-[#FCE100]">{domain}</span>
                    <button
                      type="button"
                      onClick={() => onToggleSite(domain, true)}
                      className="text-[11px] text-[#C5C5C5] hover:text-[#3CCB7F] cursor-pointer"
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
        <section className="lg:col-span-7 rounded-xl border border-[#3A3A3A] bg-[#2B2B2B] p-4">
          <div className="flex items-center justify-between gap-3 border-b border-white/8 pb-3">
            <div className="flex items-center gap-1 rounded-full bg-[#1B1B1B] p-0.5 border border-white/8">
              <button
                type="button"
                onClick={() => setRightTab('rules')}
                className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                  rightTab === 'rules' ? 'bg-[#383838] text-white' : 'text-[#C5C5C5]'
                }`}
              >
                Filter Rules ({rules.filter((r) => r.enabled).length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('log')}
                className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                  rightTab === 'log' ? 'bg-[#383838] text-white' : 'text-[#C5C5C5]'
                }`}
              >
                Telemetry ({telemetry.length})
              </button>
            </div>

            {rightTab === 'log' && telemetry.length > 0 && (
              <button
                type="button"
                onClick={onClearTelemetry}
                className="text-xs text-[#C5C5C5] hover:text-white cursor-pointer"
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
                  className="flex-1 min-w-0 rounded-md border border-[#3A3A3A] bg-[#1B1B1B] px-2.5 py-1.5 font-mono text-xs text-white placeholder-[#8E8E8E] focus:border-[#4CC2FF] focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1 rounded-md bg-[#0078D4] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1084DD] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </form>

              <div className="max-h-[420px] overflow-y-auto rounded-lg border border-white/8 bg-[#1B1B1B] divide-y divide-white/6">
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
                        className="h-3.5 w-3.5 accent-[#0078D4] cursor-pointer"
                      />
                      <span
                        className={`font-mono truncate ${
                          rule.enabled ? 'text-white' : 'text-[#8E8E8E] line-through'
                        }`}
                      >
                        {rule.raw}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      aria-label={`Remove ${rule.raw}`}
                      className="p-1 text-[#8E8E8E] hover:text-[#FF99A4] shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-3.5 max-h-[460px] overflow-y-auto rounded-lg border border-white/8 bg-[#1B1B1B] divide-y divide-white/6">
              {telemetry.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-[#8E8E8E]">
                  No requests captured yet. Browse a website and the Rust engine will record
                  filtered requests here.
                </p>
              ) : (
                telemetry.map((ev) => (
                  <div key={ev.id} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono text-white break-all">{ev.requestUrl}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#8E8E8E]">
                        {ev.timestamp} · {ev.requestType} · {ev.sourceDomain}
                        {ev.matchedFilter ? ` · ${ev.matchedFilter}` : ''}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-[11px] shrink-0 ${
                        ev.action === 'blocked' ? 'text-[#FF99A4]' : 'text-[#3CCB7F]'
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
    </div>
  );
};
