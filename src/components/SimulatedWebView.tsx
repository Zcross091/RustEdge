import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  EyeOff,
  Layers,
  ShieldAlert,
  ShieldCheck,
  ThumbsUp,
} from 'lucide-react';
import { BrowserTab, FilterRule, ShieldSettings } from '../types/browser';
import { resolveSimulatedPage } from '../data/simulatedSites';
import {
  checkNetworkRequest,
  cosmeticSelectorsForUrl,
  isShieldActiveForDomain,
} from '../engine/adblockEngine';

interface SimulatedWebViewProps {
  tab: BrowserTab;
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  isFocused: boolean;
  onFocus: () => void;
  onNavigate: (url: string) => void;
  onOpenShield: () => void;
  onToast: (message: string) => void;
}

export const SimulatedWebView: React.FC<SimulatedWebViewProps> = ({
  tab,
  rules,
  settings,
  disabledSites,
  isFocused,
  onFocus,
  onNavigate,
  onOpenShield,
  onToast,
}) => {
  const page = useMemo(() => resolveSimulatedPage(tab.url), [tab.url]);
  const [selectedVariant, setSelectedVariant] = useState(
    page.productSpec?.variants[0]?.id ?? 'graphite-copper'
  );
  const [cartAdded, setCartAdded] = useState(false);
  const [likedPosts, setLikedPosts] = useState<Record<string, boolean>>({});
  const [imageError, setImageError] = useState(false);
  const [showInspectorStrip, setShowInspectorStrip] = useState(false);

  const shieldActive = isShieldActiveForDomain(page.domain, settings, disabledSites);

  const resourceResults = useMemo(() => {
    return page.resources.map((res) => ({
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
  }, [page, rules, settings, disabledSites]);

  const blockedCount = resourceResults.filter((r) => r.result.blocked).length;

  const hiddenSelectors = useMemo(
    () => cosmeticSelectorsForUrl(page.url, rules, settings, disabledSites),
    [page.url, rules, settings, disabledSites]
  );

  const collapsedAdCount = page.adSlots.filter((slot) =>
    hiddenSelectors.includes(slot.selector)
  ).length;

  const isSlotHidden = (selector: string) => hiddenSelectors.includes(selector);

  const renderAdSlot = (slotId: string) => {
    const slot = page.adSlots.find((s) => s.id === slotId);
    if (!slot) return null;

    if (isSlotHidden(slot.selector)) {
      return null;
    }

    return (
      <div
        key={slot.id}
        className="my-5 rounded-md border border-[#D97706]/40 bg-[#1A1612] px-4 py-3.5 transition-opacity duration-150"
      >
        <div className="flex items-center justify-between gap-4 text-xs text-[#D97706] mb-1.5">
          <span className="font-mono">{slot.label}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenShield();
            }}
            className="text-xs text-[#F1F4F9] underline underline-offset-4 hover:text-[#D95D39] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {shieldActive ? 'Enable Cosmetic Hiding' : 'Re-enable Shield'}
          </button>
        </div>
        <p className="text-sm font-medium text-[#F1F4F9]">{slot.headline}</p>
        <p className="mt-1 text-xs text-[#98A2B3]">{slot.sponsor}</p>
      </div>
    );
  };

  if (tab.readerMode) {
    return (
      <div
        onClick={onFocus}
        className={`h-full overflow-y-auto bg-[#101319] transition-colors duration-150 ${
          isFocused ? 'ring-1 ring-inset ring-[#D95D39]/50' : ''
        }`}
      >
        <div className="mx-auto max-w-[68ch] px-8 py-10">
          <div className="mb-6 flex items-center justify-between border-b border-[#252A36] pb-4 text-xs text-[#98A2B3]">
            <div className="flex items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 text-[#D95D39]" />
              <span>Stylo Reader Mode</span>
              <span aria-hidden="true">·</span>
              <span>{page.domain}</span>
              <span aria-hidden="true">·</span>
              <span>{page.readTime}</span>
            </div>
            <span className="font-mono tabular-nums text-[#667085]">
              {blockedCount} blocked
            </span>
          </div>

          <h1 className="text-balance text-2xl font-semibold tracking-tight text-[#F1F4F9] leading-snug">
            {page.title}
          </h1>
          <p className="mt-3 text-sm text-[#98A2B3]">
            {page.authorOrSource} · {page.publishedLabel}
          </p>
          <p className="mt-6 text-base leading-relaxed text-[#D0D6E0]">{page.lead}</p>

          <div className="mt-8 space-y-7">
            {page.sections.length > 0 ? (
              page.sections.map((section) => (
                <section key={section.heading}>
                  <h2 className="text-lg font-semibold text-[#F1F4F9] mb-3">
                    {section.heading}
                  </h2>
                  <div className="space-y-4">
                    {section.paragraphs.map((p, idx) => (
                      <p key={idx} className="text-[15px] leading-7 text-[#C4CBD8]">
                        {p}
                      </p>
                    ))}
                  </div>
                  {section.codeSnippet && (
                    <pre className="mt-4 overflow-x-auto rounded-md border border-[#252A36] bg-[#0C0E12] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
                      <code>{section.codeSnippet}</code>
                    </pre>
                  )}
                </section>
              ))
            ) : (
              <p className="text-sm text-[#98A2B3]">
                No long-form article nodes detected on this page. Turn off Reader Mode in the Omnibox to view the interactive layout.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onFocus}
      className={`flex h-full flex-col bg-[#101319] overflow-hidden ${
        isFocused ? 'ring-1 ring-inset ring-[#D95D39]/40' : ''
      }`}
    >
      {/* Subtle Live Servo Pipeline Bar (Interactive Inspector Toggle) */}
      <div className="flex items-center justify-between gap-4 border-b border-[#252A36] bg-[#14171E] px-4 py-1.5 text-xs">
        <div className="flex items-center gap-2 min-w-0 truncate text-[#98A2B3]">
          {shieldActive ? (
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
          )}
          <span className="truncate font-mono text-[#F1F4F9]">{page.domain}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums whitespace-nowrap">
            {blockedCount}/{page.resources.length} requests blocked
          </span>
          {page.adSlots.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums whitespace-nowrap">
                {collapsedAdCount}/{page.adSlots.length} cosmetic slots hidden
              </span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowInspectorStrip((prev) => !prev);
          }}
          className="flex items-center gap-1.5 text-xs text-[#98A2B3] hover:text-[#F1F4F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Layers className="h-3.5 w-3.5" />
          <span>{showInspectorStrip ? 'Hide Requests' : 'Inspect Requests'}</span>
        </button>
      </div>

      {/* Optional Expandable Pre-Fetch Network Manifest Drawer */}
      {showInspectorStrip && (
        <div className="border-b border-[#252A36] bg-[#0C0E12] px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-xs text-[#98A2B3]">
            <span className="font-medium text-[#F1F4F9]">
              Servo ResourceManager Pre-Fetch Log
            </span>
            <span className="font-mono tabular-nums">
              {hiddenSelectors.length > 0
                ? `Stylo CSS: ${hiddenSelectors.join(', ')}`
                : 'Stylo CSS: none active'}
            </span>
          </div>
          <div className="max-h-36 overflow-y-auto divide-y divide-[#1E232E]">
            {resourceResults.map((item) => (
              <div
                key={item.url}
                className="flex items-center justify-between gap-3 py-1.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`font-mono font-medium shrink-0 w-16 ${
                      item.result.blocked ? 'text-[#DC2626]' : 'text-[#16A34A]'
                    }`}
                  >
                    {item.result.blocked ? 'Blocked' : 'Allowed'}
                  </span>
                  <span className="font-mono text-[#667085] w-24 shrink-0 truncate">
                    {item.type}
                  </span>
                  <span className="font-mono text-[#D0D6E0] truncate">{item.url}</span>
                </div>
                <span className="font-mono text-[#98A2B3] shrink-0 tabular-nums">
                  {item.result.matchedFilter ?? `${item.sizeKb} KB`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Scrollable Document Surface */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-6 py-8 md:px-10">
          {/* Top Banner Cosmetic Ad Slot (collapses cleanly when Stylo rule is active) */}
          {page.adSlots
            .filter((s) => s.placement === 'banner')
            .map((s) => renderAdSlot(s.id))}

          {/* Page Header */}
          <div className="border-b border-[#252A36] pb-6">
            <div className="flex items-center gap-2 text-xs text-[#98A2B3]">
              <span>{page.category}</span>
              <span aria-hidden="true">·</span>
              <span>{page.authorOrSource}</span>
              <span aria-hidden="true">·</span>
              <span>{page.publishedLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{page.readTime}</span>
            </div>

            <h1 className="mt-3 text-balance text-2xl md:text-3xl font-semibold tracking-tight text-[#F1F4F9] leading-tight">
              {page.title}
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[#98A2B3]">
              {page.lead}
            </p>
          </div>

          {/* Portal Start Surface */}
          {page.category === 'Portal' && (
            <div className="mt-7">
              <h2 className="text-sm font-semibold text-[#F1F4F9] mb-3">
                Test Destinations
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {page.relatedLinks.map((link) => (
                  <button
                    key={link.url}
                    type="button"
                    onClick={() => onNavigate(link.url)}
                    className="group flex items-start justify-between gap-3 rounded-md border border-[#252A36] bg-[#14171E] p-4 text-left hover:border-[#3A4256] hover:bg-[#1A1E28] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F1F4F9] group-hover:text-[#D95D39] transition-colors">
                        {link.title}
                      </p>
                      <p className="mt-1 font-mono text-xs text-[#667085] truncate">
                        {link.url}
                      </p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-[#667085] group-hover:text-[#D95D39] transition-colors mt-0.5" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Commerce Product Showcase */}
          {page.productSpec && (
            <div className="mt-7 grid grid-cols-1 md:grid-cols-12 gap-8 items-stretch">
              <div className="md:col-span-7 overflow-hidden rounded-md border border-[#252A36] bg-[#14171E]">
                {page.heroImage && !imageError ? (
                  <img
                    src={page.heroImage}
                    alt={page.heroAlt || page.title}
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="h-full w-full object-cover min-h-[260px]"
                  />
                ) : (
                  <div className="flex h-64 items-center justify-center bg-[#14171E] text-sm text-[#98A2B3]">
                    {page.title}
                  </div>
                )}
              </div>

              <div className="md:col-span-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-2xl font-semibold text-[#F1F4F9] tabular-nums">
                      {page.productSpec.price}
                    </span>
                    <span className="text-xs text-[#16A34A]">Ready to ship</span>
                  </div>

                  <div className="mt-5">
                    <p className="text-xs font-medium text-[#98A2B3] mb-2">
                      Finish Edition
                    </p>
                    <div className="space-y-2">
                      {page.productSpec.variants.map((variant) => {
                        const active = selectedVariant === variant.id;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            onClick={() => {
                              setSelectedVariant(variant.id);
                              setCartAdded(false);
                            }}
                            className={`w-full flex items-center justify-between rounded-md border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                              active
                                ? 'border-[#D95D39] bg-[#1A1E28] text-[#F1F4F9]'
                                : 'border-[#252A36] bg-[#14171E] text-[#98A2B3] hover:border-[#3A4256]'
                            }`}
                          >
                            <span className="font-medium">{variant.label}</span>
                            <span className="font-mono text-[#667085]">{variant.stock}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <dl className="mt-5 divide-y divide-[#1E232E] border-t border-b border-[#252A36]">
                    {page.productSpec.specs.map((spec) => (
                      <div
                        key={spec.label}
                        className="flex items-center justify-between py-2 text-xs"
                      >
                        <dt className="text-[#98A2B3]">{spec.label}</dt>
                        <dd className="font-mono text-[#F1F4F9] tabular-nums">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCartAdded(true);
                    onToast('Added Monolith 75 to isolated Personal workspace cart.');
                  }}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-[#D95D39] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#E56C48] transition-colors cursor-pointer"
                >
                  {cartAdded ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Added to Cart</span>
                    </>
                  ) : (
                    <span>Add to Cart</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Editorial Hero Image (Non-Commerce) */}
          {!page.productSpec && page.heroImage && (
            <figure className="mt-7 overflow-hidden rounded-md border border-[#252A36] bg-[#14171E]">
              {!imageError ? (
                <img
                  src={page.heroImage}
                  alt={page.heroAlt || page.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                  className="aspect-[16/9] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[16/9] items-center justify-center text-sm text-[#98A2B3]">
                  {page.heroAlt}
                </div>
              )}
              <figcaption className="border-t border-[#252A36] px-4 py-2.5 text-xs text-[#98A2B3]">
                Hardware-accelerated GPU surface compositing via WebRender & surfman.
              </figcaption>
            </figure>
          )}

          {/* Inline Cosmetic Ad Slots */}
          {page.adSlots
            .filter((s) => s.placement === 'inline')
            .map((s) => renderAdSlot(s.id))}

          {/* Cosmetic Hiding Confirmation Strip (Quiet metadata notice when ads were collapsed) */}
          {collapsedAdCount > 0 && (
            <div className="mt-5 flex items-center justify-between gap-3 rounded-md border border-[#252A36] bg-[#14171E] px-4 py-2.5 text-xs text-[#98A2B3]">
              <div className="flex items-center gap-2">
                <EyeOff className="h-3.5 w-3.5 text-[#16A34A]" />
                <span>
                  Stylo collapsed <strong className="font-mono text-[#F1F4F9] tabular-nums">{collapsedAdCount}</strong>{' '}
                  ad {collapsedAdCount === 1 ? 'container' : 'containers'} before paint.
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenShield}
                className="text-xs text-[#D95D39] hover:text-[#E56C48] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Adjust Shield
              </button>
            </div>
          )}

          {/* Benchmark Data Table */}
          {page.tableData && (
            <div className="mt-7 overflow-x-auto rounded-md border border-[#252A36] bg-[#14171E]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#252A36] text-[#98A2B3]">
                    {page.tableData.headers.map((header, idx) => (
                      <th
                        key={header}
                        className={`px-4 py-3 font-medium ${idx > 0 ? 'text-right' : ''}`}
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E232E]">
                  {page.tableData.rows.map((row) => (
                    <tr key={row[0]} className="hover:bg-[#1A1E28]/60 transition-colors">
                      {row.map((cell, idx) => (
                        <td
                          key={idx}
                          className={`px-4 py-3 ${
                            idx === 0
                              ? 'font-medium text-[#F1F4F9]'
                              : idx === row.length - 1
                                ? 'text-right font-mono font-medium text-[#16A34A] tabular-nums'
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

          {/* DevStream Interactive Social Feed */}
          {page.feedPosts && (
            <div className="mt-7 divide-y divide-[#252A36] border-t border-b border-[#252A36]">
              {page.feedPosts.map((post) => {
                const liked = Boolean(likedPosts[post.id]);
                return (
                  <article key={post.id} className="py-5">
                    <div className="flex items-center gap-2 text-xs text-[#98A2B3]">
                      <span className="font-semibold text-[#F1F4F9]">{post.author}</span>
                      <span className="font-mono text-[#667085]">{post.handle}</span>
                      <span aria-hidden="true">·</span>
                      <span>{post.time}</span>
                    </div>
                    <p className="mt-2.5 text-[15px] leading-relaxed text-[#D0D6E0]">
                      {post.body}
                    </p>
                    <div className="mt-3 flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() =>
                          setLikedPosts((prev) => ({
                            ...prev,
                            [post.id]: !prev[post.id],
                          }))
                        }
                        className={`flex items-center gap-1.5 text-xs transition-colors cursor-pointer ${
                          liked ? 'text-[#D95D39]' : 'text-[#98A2B3] hover:text-[#F1F4F9]'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        <span className="font-mono tabular-nums">
                          {post.likes + (liked ? 1 : 0)}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Editorial Prose Sections */}
          {page.sections.length > 0 && (
            <div className="mt-8 space-y-7 max-w-[70ch]">
              {page.sections.map((section) => (
                <section key={section.heading}>
                  <h2 className="text-lg font-semibold text-[#F1F4F9] mb-3">
                    {section.heading}
                  </h2>
                  <div className="space-y-4">
                    {section.paragraphs.map((paragraph, index) => (
                      <p key={index} className="text-[15px] leading-7 text-[#C4CBD8]">
                        {paragraph}
                      </p>
                    ))}
                  </div>
                  {section.codeSnippet && (
                    <pre className="mt-4 overflow-x-auto rounded-md border border-[#252A36] bg-[#0C0E12] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
                      <code>{section.codeSnippet}</code>
                    </pre>
                  )}
                </section>
              ))}
            </div>
          )}

          {/* Related Internal Links */}
          {page.category !== 'Portal' && page.relatedLinks.length > 0 && (
            <div className="mt-10 border-t border-[#252A36] pt-6">
              <h3 className="text-xs font-medium text-[#98A2B3] mb-3">
                Continue Exploring in Servo
              </h3>
              <div className="flex flex-wrap gap-3">
                {page.relatedLinks.map((link) => (
                  <button
                    key={link.url}
                    type="button"
                    onClick={() => onNavigate(link.url)}
                    className="flex items-center gap-1.5 rounded-md border border-[#252A36] bg-[#14171E] px-3 py-1.5 text-xs text-[#D0D6E0] hover:border-[#D95D39] hover:text-[#F1F4F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{link.title}</span>
                    <ArrowUpRight className="h-3 w-3 text-[#667085]" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
