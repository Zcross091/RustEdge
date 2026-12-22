import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Columns2,
  Compass,
  FlaskConical,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  AppView,
  BlockedEvent,
  FilterRule,
  ShieldSettings,
  Workspace,
} from './types/browser';
import { DEFAULT_FILTER_RULES } from './data/defaultFilters';
import { INITIAL_WORKSPACES, NEW_TAB_URL, titleForUrl } from './data/sites';
import { classifyRuleKind, extractDomain } from './engine/adblockEngine';
import {
  clearEngineTelemetry,
  discoverEngine,
  fetchEngineTelemetry,
  getEngineBaseUrl,
  syncEngineConfig,
  type EngineTelemetryEvent,
} from './engine/engineClient';
import { BrowserWorkspace } from './components/BrowserWorkspace';
import { ShieldLabView } from './components/ShieldLabView';
import { RustWorkspaceView } from './components/RustWorkspaceView';
import { CommandPalette } from './components/CommandPalette';

const STORAGE_KEYS = {
  workspaces: 'rustedge_workspaces_v3',
  settings: 'rustedge_shield_settings_v3',
  disabledSites: 'rustedge_disabled_sites_v3',
  rules: 'rustedge_filter_rules_v3',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_SETTINGS: ShieldSettings = {
  globalEnabled: true,
  cosmeticEnabled: true,
  lastFilterSync: 'Local',
};

export default function App() {
  const [view, setView] = useState<AppView>('browser');
  const [commandOpen, setCommandOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const omniboxInputRef = useRef<HTMLInputElement | null>(null);

  const [workspaces, setWorkspaces] = useState<Workspace[]>(() =>
    loadJson(STORAGE_KEYS.workspaces, INITIAL_WORKSPACES)
  );
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(
    () => workspaces[0]?.id ?? 'ws-dev'
  );
  const [settings, setSettings] = useState<ShieldSettings>(() =>
    loadJson(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [disabledSites, setDisabledSites] = useState<string[]>(() =>
    loadJson(STORAGE_KEYS.disabledSites, [])
  );
  const [rules, setRules] = useState<FilterRule[]>(() =>
    loadJson(STORAGE_KEYS.rules, DEFAULT_FILTER_RULES)
  );
  const [telemetry, setTelemetry] = useState<BlockedEvent[]>([]);
  const [engineBaseUrl, setEngineBaseUrl] = useState<string | null>(null);
  const [engineChecked, setEngineChecked] = useState(false);
  const [configVersion, setConfigVersion] = useState(0);
  const workspacesRef = useRef<Workspace[]>(workspaces);
  workspacesRef.current = workspaces;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.workspaces, JSON.stringify(workspaces));
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
      localStorage.setItem(STORAGE_KEYS.disabledSites, JSON.stringify(disabledSites));
      localStorage.setItem(STORAGE_KEYS.rules, JSON.stringify(rules));
    } catch {
      // Ignore storage quota errors
    }
  }, [workspaces, settings, disabledSites, rules]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0],
    [workspaces, activeWorkspaceId]
  );

  const activeTab = useMemo(
    () =>
      activeWorkspace.tabs.find((t) => t.id === activeWorkspace.activeTabId) ??
      activeWorkspace.tabs[0],
    [activeWorkspace]
  );

  const activeDomain = useMemo(() => extractDomain(activeTab.url), [activeTab.url]);

  // Connect to the local Rust browsing engine and keep retrying if it is still starting.
  useEffect(() => {
    let cancelled = false;
    const connect = async (force = false) => {
      const base = await discoverEngine(force);
      if (cancelled) return;
      setEngineBaseUrl(base);
      setEngineChecked(true);
    };
    connect(true);
    const interval = window.setInterval(() => {
      if (!getEngineBaseUrl()) {
        connect(true);
      }
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  // Push filter rules and shield state into the Rust engine whenever they change.
  useEffect(() => {
    if (!engineBaseUrl) return;
    let cancelled = false;
    syncEngineConfig(engineBaseUrl, rules, settings, disabledSites).then((ok) => {
      if (!cancelled && ok) {
        setConfigVersion((value) => value + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [engineBaseUrl, rules, settings, disabledSites]);

  // Poll real request telemetry recorded by the engine (blocked + proxied assets).
  useEffect(() => {
    if (!engineBaseUrl) {
      setTelemetry([]);
      return;
    }
    let cancelled = false;

    const locateTab = (event: EngineTelemetryEvent): { tabId: number; workspaceId: string } => {
      for (const workspace of workspacesRef.current) {
        for (const tab of workspace.tabs) {
          if (tab.url === event.sourceUrl) {
            return { tabId: tab.id, workspaceId: workspace.id };
          }
        }
      }
      for (const workspace of workspacesRef.current) {
        for (const tab of workspace.tabs) {
          if (event.sourceDomain && extractDomain(tab.url) === event.sourceDomain) {
            return { tabId: tab.id, workspaceId: workspace.id };
          }
        }
      }
      return { tabId: 0, workspaceId: '' };
    };

    const poll = async () => {
      const events = await fetchEngineTelemetry(engineBaseUrl, 200);
      if (cancelled) return;
      const mapped: BlockedEvent[] = events.map((event) => {
        const { tabId, workspaceId } = locateTab(event);
        return {
          id: event.id,
          timestamp: event.timestamp,
          tabId,
          workspaceId,
          requestUrl: event.requestUrl,
          sourceUrl: event.sourceUrl,
          sourceDomain: event.sourceDomain,
          requestType: event.requestType as BlockedEvent['requestType'],
          matchedFilter: event.matchedFilter,
          action: event.action === 'blocked' ? 'blocked' : 'allowed',
          reason: (event.reason as BlockedEvent['reason']) || 'clean_asset',
        };
      });
      setTelemetry(mapped);
    };

    poll();
    const interval = window.setInterval(poll, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [engineBaseUrl]);

  const updateWorkspace = useCallback(
    (workspaceId: string, updater: (ws: Workspace) => Workspace) => {
      setWorkspaces((prev) => prev.map((ws) => (ws.id === workspaceId ? updater(ws) : ws)));
    },
    []
  );

  const handleCreateWorkspace = useCallback((name: string) => {
    const id = `ws-${Date.now()}`;
    const tabId = Date.now();
    setWorkspaces((prev) => [
      ...prev,
      {
        id,
        name,
        accent: '#0078D4',
        activeTabId: tabId,
        splitTabId: null,
        splitRatio: 0.5,
        tabs: [
          {
            id: tabId,
            title: 'New Tab',
            url: NEW_TAB_URL,
            history: [NEW_TAB_URL],
            historyIndex: 0,
            readerMode: false,
            lastEvaluatedAt: Date.now(),
          },
        ],
        cookies: [],
      },
    ]);
    setActiveWorkspaceId(id);
  }, []);

  const handleSelectTab = useCallback(
    (tabId: number, pane: 'primary' | 'secondary' = 'primary') => {
      updateWorkspace(activeWorkspace.id, (ws) =>
        pane === 'secondary' ? { ...ws, splitTabId: tabId } : { ...ws, activeTabId: tabId }
      );
    },
    [activeWorkspace.id, updateWorkspace]
  );

  const handleJumpToTab = useCallback((workspaceId: string, tabId: number) => {
    setActiveWorkspaceId(workspaceId);
    setWorkspaces((prev) =>
      prev.map((ws) => (ws.id === workspaceId ? { ...ws, activeTabId: tabId } : ws))
    );
  }, []);

  const handleCreateTab = useCallback(() => {
    const nextId = Date.now();
    updateWorkspace(activeWorkspace.id, (ws) => ({
      ...ws,
      activeTabId: nextId,
      tabs: [
        ...ws.tabs,
        {
          id: nextId,
          title: 'New Tab',
          url: NEW_TAB_URL,
          history: [NEW_TAB_URL],
          historyIndex: 0,
          readerMode: false,
          lastEvaluatedAt: Date.now(),
        },
      ],
    }));
    setTimeout(() => {
      omniboxInputRef.current?.focus();
      omniboxInputRef.current?.select();
    }, 20);
  }, [activeWorkspace.id, updateWorkspace]);

  const handleCloseTab = useCallback(
    (tabId: number) => {
      updateWorkspace(activeWorkspace.id, (ws) => {
        if (ws.tabs.length <= 1) return ws;
        const remaining = ws.tabs
          .filter((t) => t.id !== tabId)
          .map((t) => (t.parentId === tabId ? { ...t, parentId: undefined } : t));
        const nextActive = ws.activeTabId === tabId ? remaining[0].id : ws.activeTabId;
        const nextSplit =
          ws.splitTabId === tabId
            ? remaining.find((t) => t.id !== nextActive)?.id ?? null
            : ws.splitTabId;
        return {
          ...ws,
          tabs: remaining,
          activeTabId: nextActive,
          splitTabId: nextSplit === nextActive ? null : nextSplit,
        };
      });
    },
    [activeWorkspace.id, updateWorkspace]
  );

  const handleToggleTabCollapse = useCallback(
    (tabId: number) => {
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) => (t.id === tabId ? { ...t, collapsed: !t.collapsed } : t)),
      }));
    },
    [activeWorkspace.id, updateWorkspace]
  );

  const handleNavigateTab = useCallback(
    (tabId: number, url: string) => {
      const target = url.trim() || NEW_TAB_URL;
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) => {
          if (t.id !== tabId) return t;
          if (t.url === target && t.historyIndex === t.history.length - 1) {
            return { ...t, lastEvaluatedAt: Date.now() };
          }
          const history = [...t.history.slice(0, t.historyIndex + 1), target];
          return {
            ...t,
            title: titleForUrl(target),
            url: target,
            history,
            historyIndex: history.length - 1,
            lastEvaluatedAt: Date.now(),
          };
        }),
      }));
    },
    [activeWorkspace.id, updateWorkspace]
  );

  const handleHistoryStep = useCallback(
    (tabId: number, delta: -1 | 1) => {
      const tab = activeWorkspace.tabs.find((t) => t.id === tabId);
      if (!tab) return;
      const nextIndex = tab.historyIndex + delta;
      if (nextIndex < 0 || nextIndex >= tab.history.length) return;
      const nextUrl = tab.history[nextIndex];
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) =>
          t.id === tabId
            ? { ...t, title: titleForUrl(nextUrl), url: nextUrl, historyIndex: nextIndex }
            : t
        ),
      }));
    },
    [activeWorkspace.id, activeWorkspace.tabs, updateWorkspace]
  );

  const handleReloadTab = useCallback((_tabId: number) => {
    // RealWebView reloads the engine-proxied document through its imperative handle.
  }, []);

  const handleToggleReaderMode = useCallback(
    (tabId: number) => {
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) => (t.id === tabId ? { ...t, readerMode: !t.readerMode } : t)),
      }));
    },
    [activeWorkspace.id, updateWorkspace]
  );

  const handleToggleSplitScreen = useCallback(() => {
    updateWorkspace(activeWorkspace.id, (ws) => {
      if (ws.splitTabId !== null) return { ...ws, splitTabId: null };
      const other = ws.tabs.find((t) => t.id !== ws.activeTabId);
      if (other) return { ...ws, splitTabId: other.id };
      const newId = Date.now();
      return {
        ...ws,
        splitTabId: newId,
        tabs: [
          ...ws.tabs,
          {
            id: newId,
            title: 'New Tab',
            url: NEW_TAB_URL,
            history: [NEW_TAB_URL],
            historyIndex: 0,
            readerMode: false,
            lastEvaluatedAt: Date.now(),
          },
        ],
      };
    });
  }, [activeWorkspace.id, updateWorkspace]);

  const handleToggleGlobalShield = useCallback(
    (enabled: boolean) => {
      setSettings((prev) => ({ ...prev, globalEnabled: enabled }));
    },
    []
  );

  const handleToggleSiteShield = useCallback(
    (domain: string, enabled: boolean) => {
      const normalized = domain.trim().toLowerCase();
      if (!normalized) return;
      setDisabledSites((prev) =>
        enabled
          ? prev.filter((d) => d !== normalized)
          : Array.from(new Set([...prev, normalized]))
      );
    },
    []
  );

  const handleAddRule = useCallback(
    (raw: string) => {
      setRules((prev) => [
        {
          id: `custom-${Date.now()}`,
          raw,
          listName: 'Custom',
          enabled: true,
          kind: classifyRuleKind(raw),
        },
        ...prev,
      ]);
    },
    []
  );

  const handleClearTelemetry = useCallback(() => {
    setTelemetry([]);
    const base = engineBaseUrl ?? getEngineBaseUrl();
    if (base) {
      void clearEngineTelemetry(base);
    }
  }, [engineBaseUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="edge-mica-frame flex h-screen flex-col overflow-hidden text-white">
      {/* Edge-style Unified Titlebar & Rounded Tab Strip */}
      <header className="flex h-10 shrink-0 items-end justify-between gap-3 px-2.5 pt-1.5 select-none">
        {/* Left: Original open-source RustEdge emblem + Community tag */}
        <div className="flex items-center gap-2 pb-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setView('browser')}
            className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-white/8 transition-colors cursor-pointer"
            title="RustEdge — Open-Source Community Browser"
          >
            <svg
              className="h-5 w-5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="rustedge-emblem" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#4CC2FF" />
                  <stop offset="55%" stopColor="#0078D4" />
                  <stop offset="100%" stopColor="#0D9488" />
                </linearGradient>
              </defs>
              <path
                d="M12 2.2 4.5 5.4v5.7c0 4.8 3.2 9.1 7.5 10.7 4.3-1.6 7.5-5.9 7.5-10.7V5.4L12 2.2Z"
                fill="url(#rustedge-emblem)"
              />
              <path
                d="M8.4 13.4c.7-2.6 3.1-4.3 5.8-4 1.3.2 2.4.8 3.1 1.7-.9-.3-2-.3-3 .2-1.5.7-2.3 2.2-2.2 3.8-1.8-.1-3.3-.8-3.7-1.7Z"
                fill="#FFFFFF"
                fillOpacity="0.92"
              />
            </svg>
            <span className="text-[13px] font-semibold tracking-tight text-white">
              RustEdge
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView('rust-workspace')}
            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-[#4CC2FF] hover:bg-white/10 transition-colors cursor-pointer"
            title="Community Open-Source · MPL-2.0"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#3CCB7F]" />
            OSS · MPL-2.0
          </button>
        </div>

        {/* Center: Edge-style Rounded Browser View Tabs */}
        <nav
          aria-label="Primary views"
          className="flex flex-1 items-end gap-1 min-w-0 max-w-2xl"
        >
          {(
            [
              { id: 'browser', label: 'Browser Shell', icon: Compass },
              { id: 'shield-lab', label: 'Shield Lab', icon: FlaskConical },
              { id: 'rust-workspace', label: 'privacy-shield Crate', icon: Code2 },
            ] as const
          ).map((item) => {
            const active = view === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`group relative flex h-[34px] max-w-[220px] flex-1 items-center gap-2 rounded-t-[10px] px-3 text-xs font-medium transition-colors whitespace-nowrap min-w-0 cursor-pointer ${
                  active
                    ? 'bg-[#2B2B2B] text-white shadow-[0_-1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#C5C5C5] hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active ? 'text-[#4CC2FF]' : 'text-[#8E8E8E] group-hover:text-[#C5C5C5]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Quick Search (Ctrl+K) */}
        <div className="flex items-center gap-1.5 pb-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="flex h-7 items-center gap-1.5 rounded-full border border-white/10 bg-white/6 px-3 text-xs text-[#C5C5C5] hover:bg-white/12 hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Search className="h-3 w-3 text-[#4CC2FF]" />
            <span className="hidden md:inline">Search tabs & actions</span>
            <kbd className="font-mono text-[10px] text-[#8E8E8E] ml-0.5">Ctrl+K</kbd>
          </button>
        </div>
      </header>

      {/* Main Content + Edge-style Slim Right Sidebar Rail */}
      <div className="flex flex-1 min-h-0 overflow-hidden bg-[#2B2B2B]">
        <div className="flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden">
          {view === 'browser' && (
            <BrowserWorkspace
              workspaces={workspaces}
              activeWorkspace={activeWorkspace}
              sidebarCollapsed={sidebarCollapsed}
              rules={rules}
              settings={settings}
              disabledSites={disabledSites}
              telemetry={telemetry}
              engineBaseUrl={engineBaseUrl}
              engineChecked={engineChecked}
              configVersion={configVersion}
              omniboxInputRef={omniboxInputRef}
              onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
              onSelectWorkspace={setActiveWorkspaceId}
              onCreateWorkspace={handleCreateWorkspace}
              onSelectTab={handleSelectTab}
              onCreateTab={handleCreateTab}
              onCloseTab={handleCloseTab}
              onToggleTabCollapse={handleToggleTabCollapse}
              onNavigateTab={handleNavigateTab}
              onHistoryStep={handleHistoryStep}
              onReloadTab={handleReloadTab}
              updateWorkspace={updateWorkspace}
              onToggleReaderMode={handleToggleReaderMode}
              onToggleSplitScreen={handleToggleSplitScreen}
              onUpdateSplitRatio={(ratio) =>
                updateWorkspace(activeWorkspace.id, (ws) => ({ ...ws, splitRatio: ratio }))
              }
              onToggleGlobalShield={handleToggleGlobalShield}
              onToggleCosmeticShield={(enabled) =>
                setSettings((prev) => ({ ...prev, cosmeticEnabled: enabled }))
              }
              onToggleSiteShield={handleToggleSiteShield}
              onOpenShieldLab={() => setView('shield-lab')}
            />
          )}

          {view === 'shield-lab' && (
            <ShieldLabView
              rules={rules}
              settings={settings}
              disabledSites={disabledSites}
              telemetry={telemetry}
              engineBaseUrl={engineBaseUrl}
              onAddRule={handleAddRule}
              onToggleRule={(id) =>
                setRules((prev) => prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)))
              }
              onDeleteRule={(id) => setRules((prev) => prev.filter((r) => r.id !== id))}
              onToggleGlobal={handleToggleGlobalShield}
              onToggleCosmetic={(enabled) =>
                setSettings((prev) => ({ ...prev, cosmeticEnabled: enabled }))
              }
              onToggleSite={handleToggleSiteShield}
              onClearTelemetry={handleClearTelemetry}
            />
          )}

          {view === 'rust-workspace' && <RustWorkspaceView />}
        </div>

        {/* Edge-style Slim Right Sidebar Rail */}
        <aside
          aria-label="Community sidebar"
          className="hidden sm:flex w-10 shrink-0 flex-col items-center justify-between border-l border-white/6 bg-[#242424] py-2"
        >
          <div className="flex flex-col items-center gap-1">
            {[
              { id: 'browser' as const, label: 'Browser Shell', icon: Compass },
              { id: 'shield-lab' as const, label: 'Shield Lab', icon: ShieldCheck },
              { id: 'rust-workspace' as const, label: 'Release Crate', icon: Code2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/10 text-[#4CC2FF]'
                      : 'text-[#C5C5C5] hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {active && (
                    <span className="absolute right-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-[#4CC2FF]" />
                  )}
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}

            <div className="my-1 h-px w-5 bg-white/10" />

            <button
              type="button"
              onClick={() => {
                setView('browser');
                handleToggleSplitScreen();
              }}
              title="Toggle Split Screen"
              aria-label="Toggle Split Screen"
              className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                activeWorkspace.splitTabId !== null
                  ? 'bg-[#0078D4]/25 text-[#4CC2FF]'
                  : 'text-[#C5C5C5] hover:bg-white/8 hover:text-white'
              }`}
            >
              <Columns2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              title="Quick Search (Ctrl+K)"
              aria-label="Quick Search"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#C5C5C5] hover:bg-white/8 hover:text-white transition-colors cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>

          <span
            title="Community Open-Source Build (MPL-2.0)"
            className="text-[9px] font-mono text-[#8E8E8E] [writing-mode:vertical-rl] rotate-180 select-none pb-1"
          >
            MPL-2.0
          </span>
        </aside>
      </div>

      <CommandPalette
        open={commandOpen}
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        activeDomain={activeDomain}
        settings={settings}
        disabledSites={disabledSites}
        onClose={() => setCommandOpen(false)}
        onSwitchView={setView}
        onSelectWorkspace={setActiveWorkspaceId}
        onJumpToTab={handleJumpToTab}
        onCreateTab={handleCreateTab}
        onNavigateActive={(url) => handleNavigateTab(activeTab.id, url)}
        onToggleSplitScreen={handleToggleSplitScreen}
        onToggleReaderMode={() => handleToggleReaderMode(activeTab.id)}
        onToggleGlobalShield={() => handleToggleGlobalShield(!settings.globalEnabled)}
        onToggleSiteShield={() =>
          handleToggleSiteShield(activeDomain, disabledSites.includes(activeDomain))
        }
      />
    </div>
  );
}
