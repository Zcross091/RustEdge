import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Columns2,
  Lock,
  Play,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Square,
  X,
} from 'lucide-react';
import { BrowserTab, FilterRule, ShieldSettings, Workspace } from '../types/browser';
import { resolveSimulatedPage, SIMULATED_SITE_CATALOG } from '../data/simulatedSites';
import {
  checkNetworkRequest,
  isShieldActiveForDomain,
  normalizeUrlInput,
} from '../engine/adblockEngine';
import { VerticalTabSidebar } from './VerticalTabSidebar';
import { SimulatedWebView } from './SimulatedWebView';
import { PrivacyShieldPopover } from './PrivacyShieldPopover';

interface BrowserWorkspaceProps {
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  sidebarCollapsed: boolean;
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  omniboxInputRef: React.RefObject<HTMLInputElement | null>;
  onToggleSidebar: () => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string) => void;
  onSelectTab: (tabId: number, pane?: 'primary' | 'secondary') => void;
  onCreateTab: () => void;
  onCloseTab: (tabId: number) => void;
  onToggleTabCollapse: (tabId: number) => void;
  onNavigateTab: (tabId: number, url: string) => void;
  onHistoryStep: (tabId: number, delta: -1 | 1) => void;
  onReloadTab: (tabId: number) => void;
  onToggleReaderMode: (tabId: number) => void;
  onToggleSplitScreen: () => void;
  onUpdateSplitRatio: (ratio: number) => void;
  onToggleGlobalShield: (enabled: boolean) => void;
  onToggleCosmeticShield: (enabled: boolean) => void;
  onToggleSiteShield: (domain: string, enabled: boolean) => void;
  onOpenShieldLab: () => void;
}

const DEMO_URL = 'https://news.rustwire.dev/servo-webrender-2026';
const DEMO_DOMAIN = 'news.rustwire.dev';

export const BrowserWorkspace: React.FC<BrowserWorkspaceProps> = ({
  workspaces,
  activeWorkspace,
  sidebarCollapsed,
  rules,
  settings,
  disabledSites,
  omniboxInputRef,
  onToggleSidebar,
  onSelectWorkspace,
  onCreateWorkspace,
  onSelectTab,
  onCreateTab,
  onCloseTab,
  onToggleTabCollapse,
  onNavigateTab,
  onHistoryStep,
  onReloadTab,
  onToggleReaderMode,
  onToggleSplitScreen,
  onUpdateSplitRatio,
  onToggleGlobalShield,
  onToggleCosmeticShield,
  onToggleSiteShield,
  onOpenShieldLab,
}) => {
  const [focusedPane, setFocusedPane] = useState<'primary' | 'secondary'>('primary');
  const [shieldPopoverOpen, setShieldPopoverOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [demoPhase, setDemoPhase] = useState<'idle' | 'exposing' | 'blocking'>('idle');
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const demoTimersRef = useRef<number[]>([]);

  const primaryTab: BrowserTab =
    activeWorkspace.tabs.find((t) => t.id === activeWorkspace.activeTabId) ??
    activeWorkspace.tabs[0];

  const secondaryTab: BrowserTab | null =
    activeWorkspace.splitTabId !== null
      ? activeWorkspace.tabs.find((t) => t.id === activeWorkspace.splitTabId) ?? null
      : null;

  const activeFocusedTab =
    focusedPane === 'secondary' && secondaryTab ? secondaryTab : primaryTab;

  const [omniboxValue, setOmniboxValue] = useState(activeFocusedTab.url);

  useEffect(() => {
    setOmniboxValue(activeFocusedTab.url);
  }, [activeFocusedTab.id, activeFocusedTab.url]);

  useEffect(() => {
    if (!secondaryTab && focusedPane === 'secondary') {
      setFocusedPane('primary');
    }
  }, [secondaryTab, focusedPane]);

  const stopDemo = () => {
    demoTimersRef.current.forEach((id) => window.clearTimeout(id));
    demoTimersRef.current = [];
    setDemoPhase('idle');
  };

  useEffect(() => {
    return () => {
      demoTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleToggleDemo = () => {
    if (demoPhase !== 'idle') {
      stopDemo();
      onToggleSiteShield(DEMO_DOMAIN, true);
      return;
    }

    setShieldPopoverOpen(false);
    if (activeFocusedTab.readerMode) {
      onToggleReaderMode(activeFocusedTab.id);
    }
    if (activeFocusedTab.url !== DEMO_URL) {
      onNavigateTab(activeFocusedTab.id, DEMO_URL);
    }
    if (!settings.globalEnabled) {
      onToggleGlobalShield(true);
    }
    if (!settings.cosmeticEnabled) {
      onToggleCosmeticShield(true);
    }

    // Step 1: Pause shield to expose ads & trackers on the news article
    setDemoPhase('exposing');
    onToggleSiteShield(DEMO_DOMAIN, false);

    // Step 2: Re-enable shield to block 5 requests & collapse 2 ad slots
    const t1 = window.setTimeout(() => {
      setDemoPhase('blocking');
      onToggleSiteShield(DEMO_DOMAIN, true);
    }, 2600);

    const t2 = window.setTimeout(() => {
      setDemoPhase('idle');
    }, 5800);

    demoTimersRef.current = [t1, t2];
  };

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: PointerEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const ratio = Math.min(0.75, Math.max(0.25, (e.clientX - rect.left) / rect.width));
      onUpdateSplitRatio(ratio);
    };
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingSplit, onUpdateSplitRatio]);

  const focusedPage = useMemo(
    () => resolveSimulatedPage(activeFocusedTab.url),
    [activeFocusedTab.url]
  );

  const shieldActive = isShieldActiveForDomain(
    focusedPage.domain,
    settings,
    disabledSites
  );

  const focusedBlockedCount = useMemo(
    () =>
      focusedPage.resources.filter(
        (res) =>
          checkNetworkRequest(
            res.url,
            focusedPage.url,
            res.type,
            rules,
            settings,
            disabledSites
          ).blocked
      ).length,
    [focusedPage, rules, settings, disabledSites]
  );

  const handleOmniboxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    stopDemo();
    onNavigateTab(activeFocusedTab.id, normalizeUrlInput(omniboxValue));
    setSuggestionsOpen(false);
    omniboxInputRef.current?.blur();
  };

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-[#0C0E12]">
      <VerticalTabSidebar
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        collapsed={sidebarCollapsed}
        settings={settings}
        disabledSites={disabledSites}
        onToggleCollapse={onToggleSidebar}
        onSelectWorkspace={onSelectWorkspace}
        onCreateWorkspace={onCreateWorkspace}
        onSelectTab={(tabId) => {
          stopDemo();
          onSelectTab(tabId, 'primary');
          setFocusedPane('primary');
        }}
        onCreateTab={onCreateTab}
        onCloseTab={onCloseTab}
        onToggleTabCollapse={onToggleTabCollapse}
      />

      <div className="flex flex-1 flex-col min-w-0 min-h-0">
        {/* Lean Omnibox Bar */}
        <div className="relative flex items-center gap-2 border-b border-[#252A36] bg-[#14171E] px-3 py-1.5">
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={activeFocusedTab.historyIndex <= 0}
              onClick={() => onHistoryStep(activeFocusedTab.id, -1)}
              aria-label="Back"
              className="flex h-7 w-7 items-center justify-center rounded text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={activeFocusedTab.historyIndex >= activeFocusedTab.history.length - 1}
              onClick={() => onHistoryStep(activeFocusedTab.id, 1)}
              aria-label="Forward"
              className="flex h-7 w-7 items-center justify-center rounded text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onReloadTab(activeFocusedTab.id)}
              aria-label="Reload"
              className="flex h-7 w-7 items-center justify-center rounded text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <form onSubmit={handleOmniboxSubmit} className="relative flex-1 min-w-0">
            <div className="flex items-center rounded-md border border-[#252A36] bg-[#0C0E12] px-2.5 py-1 focus-within:border-[#D95D39]">
              <Lock className="h-3 w-3 shrink-0 text-[#667085] mr-2" />
              <input
                ref={omniboxInputRef}
                type="text"
                value={omniboxValue}
                onChange={(e) => setOmniboxValue(e.target.value)}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => setTimeout(() => setSuggestionsOpen(false), 150)}
                placeholder="Enter URL..."
                aria-label="Address bar"
                className="w-full min-w-0 bg-transparent font-mono text-xs text-[#F1F4F9] placeholder-[#667085] focus:outline-none"
              />
              {demoPhase !== 'idle' && (
                <span
                  className={`ml-2 font-mono text-[11px] whitespace-nowrap shrink-0 ${
                    demoPhase === 'exposing' ? 'text-[#D97706]' : 'text-[#16A34A]'
                  }`}
                >
                  {demoPhase === 'exposing'
                    ? 'Before · Shield Off'
                    : 'After · 5 Blocked, 2 Hidden'}
                </span>
              )}
            </div>

            {suggestionsOpen && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-[#32394A] bg-[#14171E] shadow-xl shadow-black/50 divide-y divide-[#1E232E]">
                {SIMULATED_SITE_CATALOG.map((site) => (
                  <button
                    key={site.url}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      stopDemo();
                      onNavigateTab(activeFocusedTab.id, site.url);
                      setSuggestionsOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-[#1A1E28] cursor-pointer"
                  >
                    <span className="truncate text-[#F1F4F9]">{site.title}</span>
                    <span className="font-mono text-[11px] text-[#667085] shrink-0">
                      {site.domain}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </form>

          <div className="relative flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleDemo}
              title="Play Before/After Blocker Demo on News Site"
              className={`flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                demoPhase !== 'idle'
                  ? 'border-[#D95D39] bg-[#D95D39] text-white'
                  : 'border-[#252A36] bg-[#1A1E28] text-[#F1F4F9] hover:border-[#D95D39]'
              }`}
            >
              {demoPhase !== 'idle' ? (
                <Square className="h-3 w-3" />
              ) : (
                <Play className="h-3 w-3 text-[#D95D39]" />
              )}
              <span>{demoPhase !== 'idle' ? 'Stop' : 'Play Demo'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopDemo();
                setShieldPopoverOpen((open) => !open);
              }}
              className={`flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                shieldActive
                  ? 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#F1F4F9]'
                  : !settings.globalEnabled
                    ? 'border-[#DC2626]/40 bg-[#DC2626]/10 text-[#F1F4F9]'
                    : 'border-[#D97706]/40 bg-[#D97706]/10 text-[#F1F4F9]'
              }`}
            >
              {shieldActive ? (
                <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
              ) : !settings.globalEnabled ? (
                <ShieldOff className="h-3.5 w-3.5 text-[#DC2626]" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-[#D97706]" />
              )}
              <span className="font-mono tabular-nums">{focusedBlockedCount}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleReaderMode(activeFocusedTab.id)}
              title="Reader Mode"
              aria-label="Reader Mode"
              className={`flex h-7 w-7 items-center justify-center rounded-md border cursor-pointer ${
                activeFocusedTab.readerMode
                  ? 'border-[#D95D39] bg-[#D95D39]/15 text-[#F1F4F9]'
                  : 'border-[#252A36] text-[#98A2B3] hover:text-[#F1F4F9]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleSplitScreen}
              title="Split Screen"
              aria-label="Split Screen"
              className={`flex h-7 w-7 items-center justify-center rounded-md border cursor-pointer ${
                secondaryTab
                  ? 'border-[#D95D39] bg-[#D95D39]/15 text-[#F1F4F9]'
                  : 'border-[#252A36] text-[#98A2B3] hover:text-[#F1F4F9]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
            </button>

            {shieldPopoverOpen && (
              <PrivacyShieldPopover
                url={activeFocusedTab.url}
                rules={rules}
                settings={settings}
                disabledSites={disabledSites}
                onToggleGlobal={onToggleGlobalShield}
                onToggleCosmetic={onToggleCosmeticShield}
                onToggleSite={onToggleSiteShield}
                onOpenShieldLab={onOpenShieldLab}
                onClose={() => setShieldPopoverOpen(false)}
              />
            )}
          </div>
        </div>

        {/* Viewport(s) */}
        <div
          ref={splitContainerRef}
          className={`flex flex-1 min-h-0 overflow-hidden ${
            isDraggingSplit ? 'select-none cursor-col-resize' : ''
          }`}
        >
          <div
            style={{
              width: secondaryTab ? `${activeWorkspace.splitRatio * 100}%` : '100%',
            }}
            className="h-full min-w-0 overflow-hidden"
          >
            <SimulatedWebView
              tab={primaryTab}
              rules={rules}
              settings={settings}
              disabledSites={disabledSites}
              isFocused={!secondaryTab || focusedPane === 'primary'}
              onFocus={() => setFocusedPane('primary')}
              onOpenShield={() => {
                stopDemo();
                setFocusedPane('primary');
                setShieldPopoverOpen(true);
              }}
            />
          </div>

          {secondaryTab && (
            <>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize split viewports"
                onPointerDown={() => setIsDraggingSplit(true)}
                className="flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-[#0C0E12] border-x border-[#252A36] hover:bg-[#D95D39]/25"
              />

              <div
                style={{
                  width: `${(1 - activeWorkspace.splitRatio) * 100}%`,
                }}
                className="relative flex h-full flex-col min-w-0 overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#252A36] bg-[#14171E] px-2.5 py-1 text-xs">
                  <select
                    aria-label="Split pane tab"
                    value={secondaryTab.id}
                    onChange={(e) => {
                      onSelectTab(Number(e.target.value), 'secondary');
                      setFocusedPane('secondary');
                    }}
                    className="min-w-0 max-w-[220px] truncate bg-transparent text-xs text-[#98A2B3] focus:text-[#F1F4F9] focus:outline-none cursor-pointer"
                  >
                    {activeWorkspace.tabs.map((t) => (
                      <option key={t.id} value={t.id} className="bg-[#14171E]">
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={onToggleSplitScreen}
                    aria-label="Close split view"
                    className="p-0.5 text-[#667085] hover:text-[#F1F4F9] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-hidden">
                  <SimulatedWebView
                    tab={secondaryTab}
                    rules={rules}
                    settings={settings}
                    disabledSites={disabledSites}
                    isFocused={focusedPane === 'secondary'}
                    onFocus={() => setFocusedPane('secondary')}
                    onOpenShield={() => {
                      stopDemo();
                      setFocusedPane('secondary');
                      setShieldPopoverOpen(true);
                    }}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
