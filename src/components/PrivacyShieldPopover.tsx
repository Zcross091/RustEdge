import React from 'react';
import { ShieldAlert, ShieldCheck, ShieldOff, X } from 'lucide-react';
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
  onOpenShieldLab,
  onClose,
}) => {
  const page = resolveSimulatedPage(url);
  const domain = page.domain;
  const siteEnabled = !disabledSites.includes(domain);
  const effectiveActive = isShieldActiveForDomain(domain, settings, disabledSites);

  const blockedItems = page.resources
    .map((res) => ({
      ...res,
      result: checkNetworkRequest(
        res.url,
        page.url,
        res.type,
        rules,
        settings,
        disabledSites
      ),
    }))
    .filter((item) => item.result.blocked);

  const hiddenSelectors = cosmeticSelectorsForUrl(
    page.url,
    rules,
    settings,
    disabledSites
  );

  return (
    <div
      role="dialog"
      aria-label="Privacy Shield"
      className="absolute right-0 top-full z-40 mt-2 w-[320px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#32394A] bg-[#14171E] shadow-2xl shadow-black/60"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#252A36] px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          {effectiveActive ? (
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#16A34A]" />
          ) : !settings.globalEnabled ? (
            <ShieldOff className="h-4 w-4 shrink-0 text-[#DC2626]" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
          )}
          <span className="font-mono text-xs font-medium text-[#F1F4F9] truncate">
            {domain}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-[#667085] hover:text-[#F1F4F9] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="divide-y divide-[#252A36] px-4 text-xs">
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <span className="text-[#F1F4F9]">Shield on this site</span>
          <input
            type="checkbox"
            checked={siteEnabled && settings.globalEnabled}
            disabled={!settings.globalEnabled}
            onChange={() => onToggleSite(domain, !siteEnabled)}
            className="h-3.5 w-3.5 accent-[#16A34A] cursor-pointer disabled:opacity-40"
          />
        </label>
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <span className="text-[#F1F4F9]">Stylo cosmetic hiding</span>
          <input
            type="checkbox"
            checked={settings.cosmeticEnabled}
            disabled={!effectiveActive}
            onChange={() => onToggleCosmetic(!settings.cosmeticEnabled)}
            className="h-3.5 w-3.5 accent-[#D95D39] cursor-pointer disabled:opacity-40"
          />
        </label>
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <span className="text-[#98A2B3]">Global Shield</span>
          <input
            type="checkbox"
            checked={settings.globalEnabled}
            onChange={() => onToggleGlobal(!settings.globalEnabled)}
            className="h-3.5 w-3.5 accent-[#D95D39] cursor-pointer"
          />
        </label>
      </div>

      <div className="border-t border-[#252A36] bg-[#101319] px-4 py-3">
        <div className="mb-2 flex items-center justify-between text-[11px] text-[#98A2B3]">
          <span>Blocked</span>
          <span className="font-mono tabular-nums">
            {blockedItems.length} requests · {hiddenSelectors.length} CSS
          </span>
        </div>

        {blockedItems.length === 0 ? (
          <p className="text-xs text-[#667085]">
            {effectiveActive ? 'No trackers matched.' : 'Protection paused.'}
          </p>
        ) : (
          <div className="max-h-36 space-y-1.5 overflow-y-auto">
            {blockedItems.map((item) => (
              <div key={item.url} className="font-mono text-[11px]">
                <p className="truncate text-[#D0D6E0]">{item.url}</p>
                <p className="truncate text-[#667085]">
                  {item.type} · {item.result.matchedFilter}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end border-t border-[#252A36] px-4 py-2">
        <button
          type="button"
          onClick={() => {
            onOpenShieldLab();
            onClose();
          }}
          className="text-xs font-medium text-[#D95D39] hover:text-[#E56C48] cursor-pointer"
        >
          Open Shield Lab
        </button>
      </div>
    </div>
  );
};
