import React from 'react';
import {
  ExternalLink,
  EyeOff,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react';
import { FilterRule, ShieldSettings } from '../types/browser';
import { resolveSimulatedPage } from '../data/simulatedSites';
import {
  checkNetworkRequest,
  cosmeticSelectorsForUrl,
  isShieldActiveForDomain,
} from '../engine/adblockEngine';

interface PrivacyShieldPopoverProps {
  url: string;
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  onToggleGlobal: (enabled: boolean) => void;
  onToggleCosmetic: (enabled: boolean) => void;
  onToggleSite: (domain: string, enabled: boolean) => void;
  onReloadTab: () => void;
  onOpenShieldLab: () => void;
  onClose: () => void;
}

export const PrivacyShieldPopover: React.FC<PrivacyShieldPopoverProps> = ({
  url,
  rules,
  settings,
  disabledSites,
  onToggleGlobal,
  onToggleCosmetic,
  onToggleSite,
  onReloadTab,
  onOpenShieldLab,
  onClose,
}) => {
  const page = resolveSimulatedPage(url);
  const domain = page.domain;
  const siteEnabled = !disabledSites.includes(domain);
  const effectiveActive = isShieldActiveForDomain(domain, settings, disabledSites);

  const evaluations = page.resources.map((res) => ({
    ...res,
    result: checkNetworkRequest(
      res.url,
      page.url,
      res.type,
      rules,
      settings,
      disabledSites
    ),
  }));

  const blockedItems = evaluations.filter((e) => e.result.blocked);
  const hiddenSelectors = cosmeticSelectorsForUrl(
    page.url,
    rules,
    settings,
    disabledSites
  );

  return (
    <div
      role="dialog"
      aria-label="Privacy Shield Controls"
      className="absolute right-0 top-full z-40 mt-2 w-[360px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#32394A] bg-[#14171E] shadow-2xl shadow-black/60"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[#252A36] px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {effectiveActive ? (
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#16A34A]" />
            ) : !settings.globalEnabled ? (
              <ShieldOff className="h-4 w-4 shrink-0 text-[#DC2626]" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
            )}
            <span className="text-sm font-semibold text-[#F1F4F9] truncate">
              {effectiveActive
                ? 'Shield Active'
                : !settings.globalEnabled
                  ? 'Global Shield Off'
                  : 'Paused on Site'}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-[#98A2B3] truncate">{domain}</p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Privacy Shield popover"
          className="rounded p-1 text-[#667085] hover:bg-[#212633] hover:text-[#F1F4F9] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Toggle Switches */}
      <div className="divide-y divide-[#252A36] px-4">
        {/* Per-site switch */}
        <div className="flex items-center justify-between gap-4 py-3">
          <div>
            <p className="text-xs font-medium text-[#F1F4F9]">
              Protection for this site
            </p>
            <p className="text-[11px] text-[#98A2B3]">
              Persisted in redb disabled_sites table
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={siteEnabled}
            disabled={!settings.globalEnabled}
            onClick={() => onToggleSite(domain, !siteEnabled)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              siteEnabled && settings.globalEnabled ? 'bg-[#16A34A]' : 'bg-[#2A303E]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-150 ${
                siteEnabled ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Cosmetic Filtering switch */}
        <div className="flex items-center justify-between gap-4 py-3">
          <div>
            <p className="text-xs font-medium text-[#F1F4F9]">
              Stylo cosmetic filtering
            </p>
            <p className="text-[11px] text-[#98A2B3]">
              Collapse empty ad containers before paint
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.cosmeticEnabled}
            disabled={!effectiveActive}
            onClick={() => onToggleCosmetic(!settings.cosmeticEnabled)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              settings.cosmeticEnabled && effectiveActive ? 'bg-[#D95D39]' : 'bg-[#2A303E]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-150 ${
                settings.cosmeticEnabled ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Global master toggle */}
        <div className="flex items-center justify-between gap-4 py-3">
          <div>
            <p className="text-xs font-medium text-[#F1F4F9]">
              Global Privacy Shield
            </p>
            <p className="text-[11px] text-[#98A2B3]">
              Master switch across all workspaces
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.globalEnabled}
            onClick={() => onToggleGlobal(!settings.globalEnabled)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              settings.globalEnabled ? 'bg-[#D95D39]' : 'bg-[#2A303E]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-150 ${
                settings.globalEnabled ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Live Blocked Tracker List */}
      <div className="border-t border-[#252A36] bg-[#101319] px-4 py-3">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-medium text-[#F1F4F9]">
            Intercepted on this tab
          </span>
          <span className="font-mono text-[#98A2B3] tabular-nums">
            {blockedItems.length} network · {hiddenSelectors.length} CSS
          </span>
        </div>

        {blockedItems.length === 0 ? (
          <div className="py-3 text-xs text-[#667085]">
            {effectiveActive
              ? 'No trackers matched on this page.'
              : 'Filtering is paused — third-party requests are passing through.'}
          </div>
        ) : (
          <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
            {blockedItems.map((item) => (
              <div
                key={item.url}
                className="flex flex-col border-b border-[#1E232E] pb-2 last:border-b-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[#F1F4F9] truncate">{item.url}</span>
                  <span className="font-mono text-[11px] text-[#DC2626] shrink-0">
                    {item.type}
                  </span>
                </div>
                <span className="mt-0.5 font-mono text-[11px] text-[#667085] truncate">
                  Rule: {item.result.matchedFilter}
                </span>
              </div>
            ))}
          </div>
        )}

        {hiddenSelectors.length > 0 && (
          <div className="mt-2.5 flex items-center gap-1.5 border-t border-[#1E232E] pt-2 text-[11px] text-[#98A2B3]">
            <EyeOff className="h-3 w-3 shrink-0 text-[#16A34A]" />
            <span className="font-mono truncate">
              Hidden: {hiddenSelectors.join(', ')}
            </span>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-2 border-t border-[#252A36] px-4 py-2.5">
        <button
          type="button"
          onClick={() => {
            onReloadTab();
            onClose();
          }}
          className="flex items-center gap-1.5 rounded-md border border-[#252A36] bg-[#1A1E28] px-3 py-1.5 text-xs font-medium text-[#F1F4F9] hover:border-[#3A4256] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCw className="h-3.5 w-3.5" />
          <span>Reload Tab</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenShieldLab();
            onClose();
          }}
          className="flex items-center gap-1.5 text-xs font-medium text-[#D95D39] hover:text-[#E56C48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Open Shield Lab</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
