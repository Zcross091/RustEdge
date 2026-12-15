import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Columns2,
  ExternalLink,
  Lock,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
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
  onCreateTab: (parentId?: number) => void;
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
  onToast: (message: string) => void;
}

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
  onToast,
}) => {
  const [focusedPane, setFocusedPane] = useState<'primary' | 'secondary'>('primary');
  const [shieldPopoverOpen, setShieldPopoverOpen] = useState(false);
  const [omniboxSuggestionsOpen, setOmniboxSuggestionsOpen] = useState(false);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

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

  // Pointer drag handler for native WebRender split divider
  useEffect(() => {
    if (!isDraggingSplit) return;

    const handlePointerMove = (event: PointerEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const rawRatio = (event.clientX - rect.left) / rect.width;
      const clamped = Math.min(0.75, Math.max(0.25, rawRatio));
      onUpdateSplitRatio(clamped);
    };

    const handlePointerUp = () => setIsDraggingSplit(false);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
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

  const canGoBack = activeFocusedTab.historyIndex > 0;
  const canGoForward =
    activeFocusedTab.historyIndex < activeFocusedTab.history.length - 1;

  const handleOmniboxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeUrlInput(omniboxValue);
    onNavigateTab(activeFocusedTab.id, normalized);
    setOmniboxSuggestionsOpen(false);
    omniboxInputRef.current?.blur();
  };

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-[#0C0E12]">
      {/* Left Vertical Tab Sidebar */}
      <VerticalTabSidebar
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        collapsed={sidebarCollapsed}
        rules={rules}
        settings={settings}
        disabledSites={disabledSites}
        onToggleCollapse={onToggleSidebar}
        onSelectWorkspace={onSelectWorkspace}
        onCreateWorkspace={onCreateWorkspace}
        onSelectTab={(tabId) => {
          onSelectTab(tabId, 'primary');
          setFocusedPane('primary');
        }}
        onCreateTab={onCreateTab}
        onCloseTab={onCloseTab}
        onToggleTabCollapse={onToggleTabCollapse}
        onInspectCookies={onOpenShieldLab}
      />

      {/* Right Column: Omnibox Chrome + WebRender Viewport */}
      <div className="flex flex-1 flex-col min-w-0 min-h-0">
        {/* Omnibox Chrome Bar */}
        <div className="relative flex items-center gap-2.5 border-b border-[#252A36] bg-[#14171E] px-3.5 py-2">
          {/* Navigation Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!canGoBack}
              onClick={() => onHistoryStep(activeFocusedTab.id, -1)}
              title="Back"
              aria-label="Back"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!canGoForward}
              onClick={() => onHistoryStep(activeFocusedTab.id, 1)}
              title="Forward"
              aria-label="Forward"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onReloadTab(activeFocusedTab.id)}
              title="Reload Tab"
              aria-label="Reload Tab"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] transition-colors cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Omnibox Input */}
          <form onSubmit={handleOmniboxSubmit} className="relative flex-1 min-w-0">
            <div className="flex items-center rounded-md border border-[#252A36] bg-[#0C0E12] px-3 py-1.5 focus-within:border-[#D95D39] transition-colors">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#667085] mr-2" />
              <input
                ref={omniboxInputRef}
                type="text"
                value={omniboxValue}
                onChange={(e) => setOmniboxValue(e.target.value)}
                onFocus={() => setOmniboxSuggestionsOpen(true)}
                onBlur={() => setTimeout(() => setOmniboxSuggestionsOpen(false), 160)}
                placeholder="Enter URL or search Servo catalog..."
                aria-label="Address bar"
                className="w-full min-w-0 bg-transparent font-mono text-xs text-[#F1F4F9] placeholder-[#667085] focus:outline-none"
              />
              {secondaryTab && (
                <span className="ml-2 font-mono text-[11px] text-[#667085] whitespace-nowrap shrink-0">
                  {focusedPane === 'primary' ? 'Left Pane' : 'Right Pane'}
                </span>
              )}
            </div>

            {/* Quick Destinations Dropdown */}
            {omniboxSuggestionsOpen && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-md border border-[#32394A] bg-[#14171E] shadow-xl shadow-black/50">
                <div className="border-b border-[#252A36] px-3 py-1.5 text-[11px] text-[#667085]">
                  Servo Test Destinations · Type any custom URL and press Enter
                </div>
                <div className="divide-y divide-[#1E232E]">
                  {SIMULATED_SITE_CATALOG.map((site) => (
                    <button
                      key={site.url}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onNavigateTab(activeFocusedTab.id, site.url);
                        setOmniboxSuggestionsOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-[#1A1E28] transition-colors cursor-pointer"
                    >
                      <span className="truncate font-medium text-[#F1F4F9]">
                        {site.title}
                      </span>
                      <span className="font-mono text-[11px] text-[#667085] shrink-0">
                        {site.domain}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>

          {/* Right Chrome Controls: Privacy Shield, Reader Mode, Split Screen, Compatibility Fallback */}
          <div className="relative flex items-center gap-1.5 shrink-0">
            {/* Native Privacy Shield Button */}
            <button
              type="button"
              onClick={() => setShieldPopoverOpen((open) => !open)}
              className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                shieldActive
                  ? 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#F1F4F9] hover:border-[#16A34A]'
                  : !settings.globalEnabled
                    ? 'border-[#DC2626]/40 bg-[#DC2626]/10 text-[#F1F4F9] hover:border-[#DC2626]'
                    : 'border-[#D97706]/40 bg-[#D97706]/10 text-[#F1F4F9] hover:border-[#D97706]'
              }`}
            >
              {shieldActive ? (
                <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
              ) : !settings.globalEnabled ? (
                <ShieldOff className="h-3.5 w-3.5 text-[#DC2626]" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-[#D97706]" />
              )}
              <span>Shield</span>
              <span className="font-mono tabular-nums text-[#98A2B3]">
                {focusedBlockedCount}
              </span>
            </button>

            {/* Reader Mode Toggle */}
            <button
              type="button"
              onClick={() => onToggleReaderMode(activeFocusedTab.id)}
              title="Toggle Stylo Reader Mode"
              className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeFocusedTab.readerMode
                  ? 'border-[#D95D39] bg-[#D95D39]/15 text-[#F1F4F9]'
                  : 'border-[#252A36] bg-[#1A1E28] text-[#98A2B3] hover:border-[#3A4256] hover:text-[#F1F4F9]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Reader</span>
            </button>

            {/* Native Split-Screen Toggle */}
            <button
              type="button"
              onClick={onToggleSplitScreen}
              title="Toggle Dual WebRender Split-Screen"
              className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                secondaryTab
                  ? 'border-[#D95D39] bg-[#D95D39]/15 text-[#F1F4F9]'
                  : 'border-[#252A36] bg-[#1A1E28] text-[#98A2B3] hover:border-[#3A4256] hover:text-[#F1F4F9]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Split</span>
            </button>

            {/* Compatibility Fallback ("Open in System Browser") */}
            <button
              type="button"
              onClick={() =>
                onToast(
                  `Compatibility fallback queued: handing ${focusedPage.domain} to OS default browser.`
                )
              }
              title="Compatibility Fallback: Open in System Browser"
              aria-label="Open in System Browser"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#252A36] bg-[#1A1E28] text-[#98A2B3] hover:border-[#3A4256] hover:text-[#F1F4F9] transition-colors shrink-0 cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>

            {/* Privacy Shield Popover */}
            {shieldPopoverOpen && (
              <PrivacyShieldPopover
                url={activeFocusedTab.url}
                rules={rules}
                settings={settings}
                disabledSites={disabledSites}
                onToggleGlobal={onToggleGlobalShield}
                onToggleCosmetic={onToggleCosmeticShield}
                onToggleSite={onToggleSiteShield}
                onReloadTab={() => onReloadTab(activeFocusedTab.id)}
                onOpenShieldLab={onOpenShieldLab}
                onClose={() => setShieldPopoverOpen(false)}
              />
            )}
          </div>
        </div>

        {/* Main WebRender Viewport (Single or Dual Split-Screen) */}
        <div
          ref={splitContainerRef}
          className={`flex flex-1 min-h-0 overflow-hidden ${
            isDraggingSplit ? 'select-none cursor-col-resize' : ''
          }`}
        >
          {/* Primary Left WebViewId Pane */}
          <div
            style={{
              width: secondaryTab ? `${activeWorkspace.splitRatio * 100}%` : '100%',
            }}
            className="flex h-full flex-col min-w-0 overflow-hidden"
          >
            <SimulatedWebView
              tab={primaryTab}
              rules={rules}
              settings={settings}
              disabledSites={disabledSites}
              isFocused={!secondaryTab || focusedPane === 'primary'}
              onFocus={() => setFocusedPane('primary')}
              onNavigate={(url) => onNavigateTab(primaryTab.id, url)}
              onOpenShield={() => {
                setFocusedPane('primary');
                setShieldPopoverOpen(true);
              }}
              onToast={onToast}
            />
          </div>

          {/* Draggable WebRender Split Divider + Secondary Right WebViewId Pane */}
          {secondaryTab && (
            <>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize split viewports"
                onPointerDown={() => setIsDraggingSplit(true)}
                className="group relative flex w-2 shrink-0 cursor-col-resize items-center justify-center bg-[#0C0E12] border-x border-[#252A36] hover:bg-[#D95D39]/20 transition-colors"
              >
                <div className="h-10 w-0.5 rounded-full bg-[#32394A] group-hover:bg-[#D95D39] transition-colors" />
              </div>

              <div
                style={{
                  width: `${(1 - activeWorkspace.splitRatio) * 100}%`,
                }}
                className="flex h-full flex-col min-w-0 overflow-hidden"
              >
                {/* Secondary Pane Header Bar */}
                <div className="flex items-center justify-between gap-2 border-b border-[#252A36] bg-[#14171E] px-3 py-1.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] text-[#D95D39] shrink-0">
                      Split WebView
                    </span>
                    <select
                      aria-label="Select split pane tab"
                      value={secondaryTab.id}
                      onChange={(e) => {
                        onSelectTab(Number(e.target.value), 'secondary');
                        setFocusedPane('secondary');
                      }}
                      className="min-w-0 max-w-[220px] truncate rounded border border-[#252A36] bg-[#0C0E12] px-2 py-0.5 text-xs text-[#F1F4F9] focus:border-[#D95D39] focus:outline-none cursor-pointer"
                    >
                      {activeWorkspace.tabs.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={onToggleSplitScreen}
                    title="Close Split View"
                    aria-label="Close Split View"
                    className="rounded p-1 text-[#667085] hover:bg-[#212633] hover:text-[#F1F4F9] transition-colors cursor-pointer"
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
                    onNavigate={(url) => onNavigateTab(secondaryTab.id, url)}
                    onOpenShield={() => {
                      setFocusedPane('secondary');
                      setShieldPopoverOpen(true);
                    }}
                    onToast={onToast}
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
