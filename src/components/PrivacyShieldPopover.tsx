import React from 'react';
import { ShieldAlert, ShieldCheck, ShieldOff, X } from 'lucide-react';
import { BlockedEvent, FilterRule, ShieldSettings } from '../types/browser';
import {
  cosmeticSelectorsForUrl,
  extractDomain,
  isShieldActiveForDomain,
} from '../engine/adblockEngine';

interface PrivacyShieldPopoverProps {
  url: string;
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  telemetry: BlockedEvent[];
  onToggleGlobal: (enabled: boolean) => void;
  onToggleCosmetic: (enabled: boolean) => void;
  onToggleSite: (domain: string, enabled: boolean) => void;
  onOpenShieldLab: () => void;
  onClose: () => void;
}

export const PrivacyShieldPopover: React.FC<PrivacyShieldPopoverProps> = ({
  url,
  rules,
  settings,
  disabledSites,
  telemetry,
  onToggleGlobal,
  onToggleCosmetic,
  onToggleSite,
  onOpenShieldLab,
  onClose,
}) => {
  const isWebPage = /^https?:\/\//i.test(url);
  const domain = extractDomain(url);
  const siteEnabled = !disabledSites.includes(domain);
  const effectiveActive = isWebPage && isShieldActiveForDomain(domain, settings, disabledSites);

  const blockedItems = telemetry.filter(
    (event) =>
      event.action === 'blocked' &&
      (event.sourceUrl === url || (domain !== '' && event.sourceDomain === domain))
  );

  const hiddenSelectors = isWebPage
    ? cosmeticSelectorsForUrl(url, rules, settings, disabledSites)
    : [];

  return (
    <div
      role="dialog"
      aria-label="Privacy Shield"
      className="absolute right-0 top-full z-40 mt-2 w-[328px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[#3A3A3A] bg-[#2B2B2B] shadow-2xl shadow-black/70"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/8 px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          {effectiveActive ? (
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#3CCB7F]" />
          ) : !settings.globalEnabled ? (
            <ShieldOff className="h-4 w-4 shrink-0 text-[#FF99A4]" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#FCE100]" />
          )}
          <span className="text-xs font-semibold text-white truncate">
            {domain || 'New Tab'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-full p-1 text-[#8E8E8E] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="divide-y divide-white/6 px-4 text-xs">
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <span className="text-white">Tracking prevention on this site</span>
          <input
            type="checkbox"
            checked={siteEnabled && settings.globalEnabled}
            disabled={!settings.globalEnabled || !isWebPage}
            onChange={() => onToggleSite(domain, !siteEnabled)}
            className="h-3.5 w-3.5 accent-[#0078D4] cursor-pointer disabled:opacity-40"
          />
        </label>
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <span className="text-white">Cosmetic element hiding</span>
          <input
            type="checkbox"
            checked={settings.cosmeticEnabled}
            disabled={!effectiveActive}
            onChange={() => onToggleCosmetic(!settings.cosmeticEnabled)}
            className="h-3.5 w-3.5 accent-[#0078D4] cursor-pointer disabled:opacity-40"
          />
        </label>
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <span className="text-[#C5C5C5]">Global Shield</span>
          <input
            type="checkbox"
            checked={settings.globalEnabled}
            onChange={() => onToggleGlobal(!settings.globalEnabled)}
            className="h-3.5 w-3.5 accent-[#0078D4] cursor-pointer"
          />
        </label>
      </div>

      <div className="border-t border-white/8 bg-[#242424] px-4 py-3">
        <div className="mb-2 flex items-center justify-between text-[11px] text-[#C5C5C5]">
          <span>Blocked by Rust engine</span>
          <span className="font-mono tabular-nums">
            {blockedItems.length} requests · {hiddenSelectors.length} CSS
          </span>
        </div>

        {blockedItems.length === 0 ? (
          <p className="text-xs text-[#8E8E8E]">
            {!isWebPage
              ? 'Open a website to see live engine telemetry.'
              : effectiveActive
                ? 'No trackers matched on this page.'
                : 'Protection paused for this site.'}
          </p>
        ) : (
          <div className="max-h-36 space-y-1.5 overflow-y-auto">
            {blockedItems.map((item) => (
              <div key={item.id} className="font-mono text-[11px]">
                <p className="truncate text-[#E6E6E6]">{item.requestUrl}</p>
                <p className="truncate text-[#8E8E8E]">
                  {item.requestType} · {item.matchedFilter ?? 'tracker rule'}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end border-t border-white/8 px-4 py-2.5">
        <button
          type="button"
          onClick={() => {
            onOpenShieldLab();
            onClose();
          }}
          className="rounded-md bg-[#0078D4]/15 px-2.5 py-1 text-xs font-medium text-[#4CC2FF] hover:bg-[#0078D4]/25 transition-colors cursor-pointer"
        >
          Open Shield Lab
        </button>
      </div>
    </div>
  );
};
