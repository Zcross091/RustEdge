import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Columns2,
  Lock,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  X,
  MemoryStick,
} from 'lucide-react';
import {
  BlockedEvent,
  BrowserTab,
  FilterRule,
  ShieldSettings,
  Workspace,
} from '../types/browser';
import { FAVORITE_SITES } from '../data/sites';
import {
  extractDomain,
  isShieldActiveForDomain,
  normalizeUrlInput,
} from '../engine/adblockEngine';
import { VerticalTabSidebar } from './VerticalTabSidebar';
import { RealWebView, RealWebViewHandle } from './RealWebView';
import { PrivacyShieldPopover } from './PrivacyShieldPopover';

interface BrowserWorkspaceProps {
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  sidebarCollapsed: boolean;
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  telemetry: BlockedEvent[];
  engineBaseUrl: string | null;
  engineChecked: boolean;
  configVersion: number;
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
  updateWorkspace: (workspaceId: string, updater: (ws: Workspace) => Workspace) => void;
  onToggleReaderMode: (tabId: number) => void;
  onToggleSplitScreen: () => void;
  onUpdateSplitRatio: (ratio: number) => void;
  onToggleGlobalShield: (enabled: boolean) => void;
  onToggleCosmeticShield: (enabled: boolean) => void;
  onToggleSiteShield: (domain: string, enabled: boolean) => void;
  onOpenShieldLab: () => void;
}

export const BrowserWorkspace: React.FC<BrowserWorkspaceProps> = ({
  workspaces,
  activeWorkspace,
  sidebarCollapsed,
  rules,
  settings,
  disabledSites,
  telemetry,
  engineBaseUrl,
  engineChecked,
  configVersion,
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
  updateWorkspace,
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
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  
  // Refs for RealWebView instances
  const primaryWebViewRef = useRef<RealWebViewHandle | null>(null);
  const secondaryWebViewRef = useRef<RealWebViewHandle | null>(null);

  const primaryTab: BrowserTab =
    activeWorkspace.tabs.find((t) => t.id === activeWorkspace.activeTabId) ??
    activeWorkspace.tabs[0];

  const secondaryTab: BrowserTab | null =
    activeWorkspace.splitTabId !== null
      ? activeWorkspace.tabs.find((t) => t.id === activeWorkspace.splitTabId) ?? null
      : null;

  const activeFocusedTab =
    focusedPane === 'secondary' && secondaryTab ? secondaryTab : primaryTab;

  // Memory and navigation state
  const [memoryUsage, setMemoryUsage] = useState<number | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [currentUrl, setCurrentUrl] = useState(activeFocusedTab.url);
  const [currentTitle, setCurrentTitle] = useState(activeFocusedTab.title);

  const [omniboxValue, setOmniboxValue] = useState(activeFocusedTab.url);

  useEffect(() => {
    setOmniboxValue(activeFocusedTab.url);
  }, [activeFocusedTab.id, activeFocusedTab.url]);

  useEffect(() => {
    if (!secondaryTab && focusedPane === 'secondary') {
      setFocusedPane('primary');
    }
  }, [secondaryTab, focusedPane]);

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

  const focusedDomain = extractDomain(activeFocusedTab.url);

  const shieldActive = isShieldActiveForDomain(
    focusedDomain,
    settings,
    disabledSites
  );

  const focusedBlockedCount = useMemo(
    () =>
      telemetry.filter(
        (event) =>
          event.action === 'blocked' &&
          (event.sourceUrl === activeFocusedTab.url ||
            (focusedDomain !== '' && event.sourceDomain === focusedDomain))
      ).length,
    [telemetry, activeFocusedTab.url, focusedDomain]
  );

  const filteredFavorites = useMemo(() => {
    const query = omniboxValue.trim().toLowerCase();
    if (!query) return FAVORITE_SITES;
    return FAVORITE_SITES.filter(
      (site) =>
        site.title.toLowerCase().includes(query) ||
        site.domain.toLowerCase().includes(query) ||
        site.description.toLowerCase().includes(query)
    );
  }, [omniboxValue]);

  // Handlers for RealWebView events
  const handlePrimaryLoadChange = useCallback((loading: boolean) => {
    // Could show loading indicator
  }, []);

  const handlePrimaryUrlChange = useCallback((url: string) => {
    setCurrentUrl(url);
    onNavigateTab(primaryTab.id, url);
  }, [primaryTab.id, onNavigateTab]);

  const handlePrimaryTitleChange = useCallback((title: string) => {
    setCurrentTitle(title);
    // Update tab title in workspace
    updateWorkspace(activeWorkspace.id, (ws) => ({
      ...ws,
      tabs: ws.tabs.map((t) =>
        t.id === primaryTab.id ? { ...t, title } : t
      ),
    }));
  }, [primaryTab.id, activeWorkspace.id, updateWorkspace]);

  const handlePrimaryMemoryUpdate = useCallback((usedMB: number | null) => {
    if (focusedPane === 'primary') {
      setMemoryUsage(usedMB);
    }
  }, [focusedPane]);

  const handlePrimaryCanGoBackChange = useCallback((canGoBack: boolean) => {
    if (focusedPane === 'primary') {
      setCanGoBack(canGoBack);
    }
  }, [focusedPane]);

  const handlePrimaryCanGoForwardChange = useCallback((canGoForward: boolean) => {
    if (focusedPane === 'primary') {
      setCanGoForward(canGoForward);
    }
  }, [focusedPane]);

  const handleSecondaryLoadChange = useCallback((loading: boolean) => {
    // Could show loading indicator
  }, []);

  const handleSecondaryUrlChange = useCallback((url: string) => {
    setCurrentUrl(url);
    if (secondaryTab) {
      onNavigateTab(secondaryTab.id, url);
    }
  }, [secondaryTab, onNavigateTab]);

  const handleSecondaryTitleChange = useCallback((title: string) => {
    setCurrentTitle(title);
    if (secondaryTab) {
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) =>
          t.id === secondaryTab!.id ? { ...t, title } : t
        ),
      }));
    }
  }, [secondaryTab, activeWorkspace.id, updateWorkspace]);

  const handleSecondaryMemoryUpdate = useCallback((usedMB: number | null) => {
    if (focusedPane === 'secondary') {
      setMemoryUsage(usedMB);
    }
  }, [focusedPane]);

  const handleSecondaryCanGoBackChange = useCallback((canGoBack: boolean) => {
    if (focusedPane === 'secondary') {
      setCanGoBack(canGoBack);
    }
  }, [focusedPane]);

  const handleSecondaryCanGoForwardChange = useCallback((canGoForward: boolean) => {
    if (focusedPane === 'secondary') {
      setCanGoForward(canGoForward);
    }
  }, [focusedPane]);

  const handleOmniboxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!omniboxValue.trim()) return;
    onNavigateTab(activeFocusedTab.id, normalizeUrlInput(omniboxValue));
    setSuggestionsOpen(false);
    omniboxInputRef.current?.blur();
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 overflow-hidden bg-[#2B2B2B]">
      {/* Edge-style Fluent Pill Toolbar */}
      <div className="relative flex items-center gap-2 bg-[#2B2B2B] px-2.5 pt-2 pb-1.5">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={!canGoBack || activeFocusedTab.historyIndex <= 0}
            onClick={() => {
              const webview =
                focusedPane === 'secondary' ? secondaryWebViewRef.current : primaryWebViewRef.current;
              webview?.goBack();
              onHistoryStep(activeFocusedTab.id, -1);
            }}
            aria-label="Back"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#C5C5C5] hover:bg-white/10 hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canGoForward || activeFocusedTab.historyIndex >= activeFocusedTab.history.length - 1}
            onClick={() => {
              const webview =
                focusedPane === 'secondary' ? secondaryWebViewRef.current : primaryWebViewRef.current;
              webview?.goForward();
              onHistoryStep(activeFocusedTab.id, 1);
            }}
            aria-label="Forward"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#C5C5C5] hover:bg-white/10 hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const webview =
                focusedPane === 'secondary' ? secondaryWebViewRef.current : primaryWebViewRef.current;
              webview?.reload();
              onReloadTab(activeFocusedTab.id);
            }}
            aria-label="Reload"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#C5C5C5] hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          {/* Memory status pill */}
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full border border-white/8 bg-white/6 text-[10px] text-[#C5C5C5] shrink-0">
            <MemoryStick className="h-3 w-3 shrink-0 text-[#4CC2FF]" />
            <span>
              {memoryUsage !== null ? `${memoryUsage} MB` : '—'}
            </span>
          </div>
        </div>

        {/* Full Pill Omnibox with Inside-the-Pill Actions */}
        <form onSubmit={handleOmniboxSubmit} className="relative flex-1 min-w-0">
          <div className="flex h-[34px] items-center rounded-full border border-white/10 bg-[#1B1B1B] pl-3 pr-1.5 shadow-inner focus-within:border-[#4CC2FF] focus-within:ring-1 focus-within:ring-[#4CC2FF]/40 transition-all">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#8E8E8E] mr-2" />
            <input
              ref={omniboxInputRef}
              type="text"
              value={omniboxValue}
              onChange={(e) => setOmniboxValue(e.target.value)}
              onFocus={() => setSuggestionsOpen(true)}
              onBlur={() => setTimeout(() => setSuggestionsOpen(false), 150)}
              placeholder="Search or enter web address"
              aria-label="Address bar"
              className="w-full min-w-0 bg-transparent text-[13px] text-white placeholder-[#8E8E8E] focus:outline-none"
            />
            <div className="flex items-center gap-0.5 shrink-0 ml-1">
              <button
                type="button"
                onClick={() => onToggleReaderMode(activeFocusedTab.id)}
                title="Enter Immersive Reader"
                aria-label="Reader Mode"
                className={`flex h-6 w-6 items-center justify-center rounded-full cursor-pointer transition-colors ${
                  activeFocusedTab.readerMode
                    ? 'bg-[#0078D4] text-white'
                    : 'text-[#C5C5C5] hover:bg-white/10 hover:text-white'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setShieldPopoverOpen((open) => !open);
                }}
                title="Tracking Prevention & Shield"
                className={`flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  shieldActive
                    ? 'bg-[#3CCB7F]/15 text-[#3CCB7F] hover:bg-[#3CCB7F]/25'
                    : !settings.globalEnabled
                      ? 'bg-[#FF99A4]/15 text-[#FF99A4] hover:bg-[#FF99A4]/25'
                      : 'bg-[#FCE100]/15 text-[#FCE100] hover:bg-[#FCE100]/25'
                }`}
              >
                {shieldActive ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : !settings.globalEnabled ? (
                  <ShieldOff className="h-3.5 w-3.5" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" />
                )}
                <span className="font-mono tabular-nums">{focusedBlockedCount}</span>
              </button>
            </div>
          </div>

          {suggestionsOpen && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-[#3A3A3A] bg-[#2B2B2B] shadow-2xl shadow-black/60 divide-y divide-white/6">
              {omniboxValue.trim() !== '' && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onNavigateTab(activeFocusedTab.id, normalizeUrlInput(omniboxValue));
                    setSuggestionsOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs hover:bg-white/8 cursor-pointer transition-colors"
                >
                  <span className="truncate text-[#8FD3FF] font-medium">
                    Search DuckDuckGo for “{omniboxValue.trim()}”
                  </span>
                  <span className="font-mono text-[11px] text-[#8E8E8E] shrink-0">
                    privacy search
                  </span>
                </button>
              )}
              {filteredFavorites.map((site) => (
                <button
                  key={site.url}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onNavigateTab(activeFocusedTab.id, site.url);
                    setSuggestionsOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs hover:bg-white/8 cursor-pointer transition-colors"
                >
                  <span className="truncate text-white font-medium">{site.title}</span>
                  <span className="font-mono text-[11px] text-[#8E8E8E] shrink-0">
                    {site.domain}
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Right Toolbar Actions */}
        <div className="relative flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleSplitScreen}
            title="Split Screen"
            aria-label="Split Screen"
            className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer transition-colors ${
              secondaryTab
                ? 'bg-[#0078D4] text-white'
                : 'text-[#C5C5C5] hover:bg-white/10 hover:text-white'
            }`}
          >
            <Columns2 className="h-4 w-4" />
          </button>

          {shieldPopoverOpen && (
            <PrivacyShieldPopover
              url={activeFocusedTab.url}
              rules={rules}
              settings={settings}
              disabledSites={disabledSites}
              telemetry={telemetry}
              onToggleGlobal={onToggleGlobalShield}
              onToggleCosmetic={onToggleCosmeticShield}
              onToggleSite={onToggleSiteShield}
              onOpenShieldLab={onOpenShieldLab}
              onClose={() => setShieldPopoverOpen(false)}
            />
          )}
        </div>
      </div>

      {/* Edge-style Favorites Bar */}
      <div className="flex h-7 shrink-0 items-center gap-1 overflow-x-auto border-b border-white/6 bg-[#2B2B2B] px-3 pb-1">
        {FAVORITE_SITES.map((site) => {
          const isCurrent = activeFocusedTab.url === site.url;
          return (
            <button
              key={site.url}
              type="button"
              onClick={() => {
                onNavigateTab(activeFocusedTab.id, site.url);
              }}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-white/12 text-white'
                  : 'text-[#C5C5C5] hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-[#4CC2FF]/80 shrink-0" />
              <span className="max-w-[160px] truncate">{site.domain}</span>
            </button>
          );
        })}
      </div>

      {/* Vertical Tabs + Rounded Inset Web Viewport Frame */}
      <div className="flex flex-1 min-h-0 overflow-hidden bg-[#242424] p-1.5 gap-1.5">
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
            onSelectTab(tabId, 'primary');
            setFocusedPane('primary');
          }}
          onCreateTab={onCreateTab}
          onCloseTab={onCloseTab}
          onToggleTabCollapse={onToggleTabCollapse}
        />

        {/* Signature Edge Rounded Content Frame */}
        <div
          ref={splitContainerRef}
          className={`flex flex-1 min-w-0 min-h-0 overflow-hidden rounded-[10px] border border-[#3A3A3A] bg-[#191919] shadow-sm ${
            isDraggingSplit ? 'select-none cursor-col-resize' : ''
          }`}
        >
          <div
            style={{
              width: secondaryTab ? `${activeWorkspace.splitRatio * 100}%` : '100%',
            }}
            className="h-full min-w-0 overflow-hidden"
          >
            <RealWebView
              ref={primaryWebViewRef}
              tab={primaryTab}
              isFocused={!secondaryTab || focusedPane === 'primary'}
              engineBaseUrl={engineBaseUrl}
              engineChecked={engineChecked}
              configVersion={configVersion}
              onFocus={() => setFocusedPane('primary')}
              onLoadChange={handlePrimaryLoadChange}
              onNavigate={(url) => onNavigateTab(primaryTab.id, url)}
              onUrlChange={handlePrimaryUrlChange}
              onTitleChange={handlePrimaryTitleChange}
              onMemoryUpdate={handlePrimaryMemoryUpdate}
              onCanGoBackChange={handlePrimaryCanGoBackChange}
              onCanGoForwardChange={handlePrimaryCanGoForwardChange}
            />
          </div>

          {secondaryTab && (
            <>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize split viewports"
                onPointerDown={() => setIsDraggingSplit(true)}
                className="flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-[#242424] border-x border-[#3A3A3A] hover:bg-[#0078D4]/40 transition-colors"
              />

              <div
                style={{
                  width: `${(1 - activeWorkspace.splitRatio) * 100}%`,
                }}
                className="relative flex h-full flex-col min-w-0 overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#3A3A3A] bg-[#2B2B2B] px-3 py-1 text-xs">
                  <select
                    aria-label="Split pane tab"
                    value={secondaryTab.id}
                    onChange={(e) => {
                      onSelectTab(Number(e.target.value), 'secondary');
                      setFocusedPane('secondary');
                    }}
                    className="min-w-0 max-w-[240px] truncate bg-transparent text-xs text-[#C5C5C5] focus:text-white focus:outline-none cursor-pointer"
                  >
                    {activeWorkspace.tabs.map((t) => (
                      <option key={t.id} value={t.id} className="bg-[#2B2B2B] text-white">
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={onToggleSplitScreen}
                    aria-label="Close split view"
                    className="rounded-full p-0.5 text-[#8E8E8E] hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-hidden">
                  <RealWebView
                    ref={secondaryWebViewRef}
                    tab={secondaryTab}
                    isFocused={focusedPane === 'secondary'}
                    engineBaseUrl={engineBaseUrl}
                    engineChecked={engineChecked}
                    configVersion={configVersion}
                    onFocus={() => setFocusedPane('secondary')}
                    onLoadChange={handleSecondaryLoadChange}
                    onNavigate={(url) => onNavigateTab(secondaryTab.id, url)}
                    onUrlChange={handleSecondaryUrlChange}
                    onTitleChange={handleSecondaryTitleChange}
                    onMemoryUpdate={handleSecondaryMemoryUpdate}
                    onCanGoBackChange={handleSecondaryCanGoBackChange}
                    onCanGoForwardChange={handleSecondaryCanGoForwardChange}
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
