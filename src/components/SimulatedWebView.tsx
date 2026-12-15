import React, { useMemo, useState } from 'react';
import { BrowserTab, FilterRule, ShieldSettings } from '../types/browser';
import { resolveSimulatedPage } from '../data/simulatedSites';
import { cosmeticSelectorsForUrl } from '../engine/adblockEngine';

interface SimulatedWebViewProps {
  tab: BrowserTab;
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  isFocused: boolean;
  onFocus: () => void;
  onOpenShield: () => void;
}

export const SimulatedWebView: React.FC<SimulatedWebViewProps> = ({
  tab,
  rules,
  settings,
  disabledSites,
  isFocused,
  onFocus,
  onOpenShield,
}) => {
  const page = useMemo(() => resolveSimulatedPage(tab.url), [tab.url]);
  const [imageError, setImageError] = useState(false);

  const hiddenSelectors = useMemo(
    () => cosmeticSelectorsForUrl(page.url, rules, settings, disabledSites),
    [page.url, rules, settings, disabledSites]
  );

  const renderAdSlots = (placement: 'banner' | 'inline') =>
    page.adSlots
      .filter(
        (slot) =>
          slot.placement === placement && !hiddenSelectors.includes(slot.selector)
      )
      .map((slot) => (
        <div
          key={slot.id}
          className="my-5 flex items-center justify-between gap-4 rounded-md border border-[#D97706]/35 bg-[#191511] px-4 py-3"
        >
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#F1F4F9]">{slot.headline}</p>
            <p className="mt-0.5 font-mono text-[11px] text-[#D97706]">
              {slot.label} · {slot.sponsor}
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenShield();
            }}
            className="text-xs text-[#98A2B3] hover:text-[#F1F4F9] underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Block
          </button>
        </div>
      ));

  return (
    <div
      onClick={onFocus}
      className={`h-full overflow-y-auto bg-[#101319] ${
        isFocused ? 'ring-1 ring-inset ring-[#D95D39]/35' : ''
      }`}
    >
      <article className="mx-auto max-w-[68ch] px-7 py-9">
        {!tab.readerMode && renderAdSlots('banner')}

        <p className="text-xs text-[#98A2B3]">
          {tab.readerMode ? `Reader Mode · ${page.domain}` : page.subtitle}
        </p>

        <h1 className="mt-2.5 text-balance text-2xl font-semibold tracking-tight text-[#F1F4F9] leading-snug">
          {page.title}
        </h1>

        {!tab.readerMode && page.heroImage && !imageError && (
          <div className="mt-6 overflow-hidden rounded-md border border-[#252A36] bg-[#14171E]">
            <img
              src={page.heroImage}
              alt={page.heroAlt || page.title}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="aspect-[16/9] w-full object-cover"
            />
          </div>
        )}

        {!tab.readerMode && renderAdSlots('inline')}

        <div className="mt-6 space-y-4">
          {page.paragraphs.map((text, idx) => (
            <p key={idx} className="text-[15px] leading-7 text-[#C4CBD8]">
              {text}
            </p>
          ))}
        </div>

        {page.codeSnippet && (
          <pre className="mt-6 overflow-x-auto rounded-md border border-[#252A36] bg-[#0C0E12] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
            <code>{page.codeSnippet}</code>
          </pre>
        )}

        {page.tableData && (
          <div className="mt-6 overflow-x-auto rounded-md border border-[#252A36] bg-[#14171E]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#252A36] text-[#98A2B3]">
                  {page.tableData.headers.map((h, i) => (
                    <th key={h} className={`px-4 py-2.5 font-medium ${i > 0 ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E232E]">
                {page.tableData.rows.map((row) => (
                  <tr key={row[0]}>
                    {row.map((cell, i) => (
                      <td
                        key={i}
                        className={`px-4 py-2.5 ${
                          i === 0
                            ? 'font-medium text-[#F1F4F9]'
                            : i === row.length - 1
                              ? 'text-right font-mono text-[#16A34A] tabular-nums'
                              : 'text-right font-mono text-[#D0D6E0] tabular-nums'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
};
