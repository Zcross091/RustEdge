import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Command } from 'lucide-react';
import {
  AppView,
  BlockedEvent,
  FilterRule,
  RoadmapMilestone,
  ShieldSettings,
  Workspace,
} from './types/browser';
import { DEFAULT_FILTER_RULES } from './data/defaultFilters';
import { INITIAL_WORKSPACES, resolveSimulatedPage } from './data/simulatedSites';
import { INITIAL_ROADMAP } from './data/rustWorkspaceFiles';
import {
  checkNetworkRequest,
  classifyRuleKind,
  extractDomain,
} from './engine/adblockEngine';
import { BrowserWorkspace } from './components/BrowserWorkspace';
import { ShieldLabView } from './components/ShieldLabView';
import { RustWorkspaceView } from './components/RustWorkspaceView';
import { CommandPalette } from './components/CommandPalette';

const STORAGE_KEYS = {
  workspaces: 'rustedge_workspaces_v1',
  settings: 'rustedge_shield_settings_v1',
  disabledSites: 'rustedge_disabled_sites_v1',
  rules: 'rustedge_filter_rules_v1',
  roadmap: 'rustedge_roadmap_v1',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatNowTime(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

const DEFAULT_SETTINGS: ShieldSettings = {
  globalEnabled: true,
  cosmeticEnabled: true,
  lastFilterSync: 'Today · EasyList + EasyPrivacy',
};

export default function App() {
  const [view, setView] = useState<AppView>('browser');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const omniboxInputRef = useRef<HTMLInputElement | null>(null);

  const [workspaces, setWorkspaces] = useState<Workspace[]>(() =>
    loadJson<Workspace[]>(STORAGE_KEYS.workspaces, INITIAL_WORKSPACES)
  );
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(
    () => workspaces[0]?.id ?? 'ws-dev'
  );
  const [settings, setSettings] = useState<ShieldSettings>(() =>
    loadJson<ShieldSettings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [disabledSites, setDisabledSites] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.disabledSites, [])
  );
  const [rules, setRules] = useState<FilterRule[]>(() =>
    loadJson<FilterRule[]>(STORAGE_KEYS.rules, DEFAULT_FILTER_RULES)
  );
  const [roadmap, setRoadmap] = useState<RoadmapMilestone[]>(() =>
    loadJson<RoadmapMilestone[]>(STORAGE_KEYS.roadmap, INITIAL_ROADMAP)
  );
  const [telemetry, setTelemetry] = useState<BlockedEvent[]>([]);

  // Persist state to localStorage (redb simulation)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.workspaces, JSON.stringify(workspaces));
    } catch {
      // Ignore storage quota issues
    }
  }, [workspaces]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.disabledSites, JSON.stringify(disabledSites));
    } catch {
      // Ignore storage quota issues
    }
  }, [disabledSites]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.rules, JSON.stringify(rules));
    } catch {
      // Ignore storage quota issues
    }
  }, [rules]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.roadmap, JSON.stringify(roadmap));
    } catch {
      // Ignore storage quota issues
    }
  }, [roadmap]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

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

  // Helper to evaluate a page's sub-resources and emit telemetry events
  const recordPageTelemetry = useCallback(
    (
      tabId: number,
      workspaceId: string,
      url: string,
      currentRules: FilterRule[],
      currentSettings: ShieldSettings,
      currentDisabled: string[]
    ) => {
      const page = resolveSimulatedPage(url);
      const time = formatNowTime();
      const events: BlockedEvent[] = page.resources.map((res, idx) => {
        const resMatch = checkNetworkRequest(
          res.url,
          page.url,
          res.type,
          currentRules,
          currentSettings,
          currentDisabled
        );
        return {
          id: `${Date.now()}-${tabId}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: time,
          tabId,
          workspaceId,
          requestUrl: res.url,
          sourceDomain: page.domain,
          requestType: res.type,
          matchedFilter: resMatch.matchedFilter,
          action: resMatch.blocked ? 'blocked' : 'allowed',
          reason: resMatch.reason,
        };
      });

      setTelemetry((prev) => [...events.reverse(), ...prev].slice(0, 180));
    },
    []
  );

  // Seed initial telemetry for the opening tab on mount
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    recordPageTelemetry(
      activeTab.id,
      activeWorkspace.id,
      activeTab.url,
      rules,
      settings,
      disabledSites
    );
  }, [
    activeTab.id,
    activeTab.url,
    activeWorkspace.id,
    disabledSites,
    recordPageTelemetry,
    rules,
    settings,
  ]);

  const updateWorkspace = useCallback(
    (workspaceId: string, updater: (ws: Workspace) => Workspace) => {
      setWorkspaces((prev) =>
        prev.map((ws) => (ws.id === workspaceId ? updater(ws) : ws))
      );
    },
    []
  );

  const handleSelectWorkspace = useCallback((workspaceId: string) => {
    setActiveWorkspaceId(workspaceId);
  }, []);

  const handleCreateWorkspace = useCallback(
    (name: string) => {
      const id = `ws-${Date.now()}`;
      const startTabId = Date.now();
      const newWorkspace: Workspace = {
        id,
        name,
        accent: '#D95D39',
        activeTabId: startTabId,
        splitTabId: null,
        splitRatio: 0.5,
        tabs: [
          {
            id: startTabId,
            title: 'RustEdge Start — Local New Tab',
            url: 'https://search.rustedge.local/',
            history: ['https://search.rustedge.local/'],
            historyIndex: 0,
            readerMode: false,
            lastEvaluatedAt: Date.now(),
          },
        ],
        cookies: [],
      };
      setWorkspaces((prev) => [...prev, newWorkspace]);
      setActiveWorkspaceId(id);
      showToast(`Created isolated "${name}" workspace with a fresh CookieJar.`);
    },
    [showToast]
  );

  const handleSelectTab = useCallback(
    (tabId: number, pane: 'primary' | 'secondary' = 'primary') => {
      updateWorkspace(activeWorkspace.id, (ws) => {
        if (pane === 'secondary') {
          return { ...ws, splitTabId: tabId };
        }
        return { ...ws, activeTabId: tabId };
      });
    },
    [activeWorkspace.id, updateWorkspace]
  );

  const handleJumpToTab = useCallback((workspaceId: string, tabId: number) => {
    setActiveWorkspaceId(workspaceId);
    setWorkspaces((prev) =>
      prev.map((ws) =>
        ws.id === workspaceId ? { ...ws, activeTabId: tabId } : ws
      )
    );
  }, []);

  const handleCreateTab = useCallback(
    (parentId?: number) => {
      const nextId = Date.now() + Math.floor(Math.random() * 100);
      const defaultUrl = parentId
        ? 'https://docs.servo.org/architecture'
        : 'https://search.rustedge.local/';
      const page = resolveSimulatedPage(defaultUrl);

      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        activeTabId: nextId,
        tabs: [
          ...ws.tabs.map((t) =>
            t.id === parentId ? { ...t, collapsed: false } : t
          ),
          {
            id: nextId,
            title: page.title,
            url: page.url,
            history: [page.url],
            historyIndex: 0,
            parentId,
            readerMode: false,
            lastEvaluatedAt: Date.now(),
          },
        ],
      }));

      recordPageTelemetry(
        nextId,
        activeWorkspace.id,
        page.url,
        rules,
        settings,
        disabledSites
      );

      setTimeout(() => {
        omniboxInputRef.current?.focus();
        omniboxInputRef.current?.select();
      }, 30);
    },
    [
      activeWorkspace.id,
      disabledSites,
      recordPageTelemetry,
      rules,
      settings,
      updateWorkspace,
    ]
  );

  const handleCloseTab = useCallback(
    (tabId: number) => {
      updateWorkspace(activeWorkspace.id, (ws) => {
        if (ws.tabs.length <= 1) return ws;
        const remaining = ws.tabs
          .filter((t) => t.id !== tabId)
          .map((t) => (t.parentId === tabId ? { ...t, parentId: undefined } : t));
        const nextActive =
          ws.activeTabId === tabId ? remaining[0].id : ws.activeTabId;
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
        tabs: ws.tabs.map((t) =>
          t.id === tabId ? { ...t, collapsed: !t.collapsed } : t
        ),
      }));
    },
    [activeWorkspace.id, updateWorkspace]
  );

  const handleNavigateTab = useCallback(
    (tabId: number, url: string) => {
      const page = resolveSimulatedPage(url);
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) => {
          if (t.id !== tabId) return t;
          const nextHistory = [
            ...t.history.slice(0, t.historyIndex + 1),
            page.url,
          ];
          return {
            ...t,
            title: page.title,
            url: page.url,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
            lastEvaluatedAt: Date.now(),
          };
        }),
      }));

      recordPageTelemetry(
        tabId,
        activeWorkspace.id,
        page.url,
        rules,
        settings,
        disabledSites
      );
    },
    [
      activeWorkspace.id,
      disabledSites,
      recordPageTelemetry,
      rules,
      settings,
      updateWorkspace,
    ]
  );

  const handleHistoryStep = useCallback(
    (tabId: number, delta: -1 | 1) => {
      const tab = activeWorkspace.tabs.find((t) => t.id === tabId);
      if (!tab) return;
      const nextIndex = tab.historyIndex + delta;
      if (nextIndex < 0 || nextIndex >= tab.history.length) return;
      const targetUrl = tab.history[nextIndex];
      const page = resolveSimulatedPage(targetUrl);

      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) =>
          t.id === tabId
            ? {
                ...t,
                title: page.title,
                url: page.url,
                historyIndex: nextIndex,
                lastEvaluatedAt: Date.now(),
              }
            : t
        ),
      }));

      recordPageTelemetry(
        tabId,
        activeWorkspace.id,
        page.url,
        rules,
        settings,
        disabledSites
      );
    },
    [
      activeWorkspace.id,
      activeWorkspace.tabs,
      disabledSites,
      recordPageTelemetry,
      rules,
      settings,
      updateWorkspace,
    ]
  );

  const handleReloadTab = useCallback(
    (tabId: number) => {
      const tab = activeWorkspace.tabs.find((t) => t.id === tabId);
      if (!tab) return;
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) =>
          t.id === tabId ? { ...t, lastEvaluatedAt: Date.now() } : t
        ),
      }));
      recordPageTelemetry(
        tabId,
        activeWorkspace.id,
        tab.url,
        rules,
        settings,
        disabledSites
      );
      showToast(`Reloaded ${extractDomain(tab.url)} through Servo ResourceManager.`);
    },
    [
      activeWorkspace.id,
      activeWorkspace.tabs,
      disabledSites,
      recordPageTelemetry,
      rules,
      settings,
      showToast,
      updateWorkspace,
    ]
  );

  const handleToggleReaderMode = useCallback(
    (tabId: number) => {
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) =>
          t.id === tabId ? { ...t, readerMode: !t.readerMode } : t
        ),
      }));
    },
    [activeWorkspace.id, updateWorkspace]
  );

  const handleToggleSplitScreen = useCallback(() => {
    updateWorkspace(activeWorkspace.id, (ws) => {
      if (ws.splitTabId !== null) {
        return { ...ws, splitTabId: null };
      }
      const candidate = ws.tabs.find((t) => t.id !== ws.activeTabId);
      if (candidate) {
        return { ...ws, splitTabId: candidate.id };
      }
      // If only 1 tab exists, spawn Servo docs as the right split pane
      const newTabId = Date.now();
      const docPage = resolveSimulatedPage('https://docs.servo.org/architecture');
      return {
        ...ws,
        splitTabId: newTabId,
        tabs: [
          ...ws.tabs,
          {
            id: newTabId,
            title: docPage.title,
            url: docPage.url,
            history: [docPage.url],
            historyIndex: 0,
            readerMode: false,
            lastEvaluatedAt: Date.now(),
          },
        ],
      };
    });
  }, [activeWorkspace.id, updateWorkspace]);

  const handleUpdateSplitRatio = useCallback(
    (ratio: number) => {
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        splitRatio: ratio,
      }));
    },
    [activeWorkspace.id, updateWorkspace]
  );

  // Privacy Shield mutations (mirrored in redb)
  const handleToggleGlobalShield = useCallback(
    (enabled: boolean) => {
      const nextSettings = { ...settings, globalEnabled: enabled };
      setSettings(nextSettings);
      recordPageTelemetry(
        activeTab.id,
        activeWorkspace.id,
        activeTab.url,
        rules,
        nextSettings,
        disabledSites
      );
      showToast(
        enabled
          ? 'Global Privacy Shield enabled.'
          : 'Global Privacy Shield disabled across all tabs.'
      );
    },
    [
      activeTab.id,
      activeTab.url,
      activeWorkspace.id,
      disabledSites,
      recordPageTelemetry,
      rules,
      settings,
      showToast,
    ]
  );

  const handleToggleCosmeticShield = useCallback(
    (enabled: boolean) => {
      setSettings((prev) => ({ ...prev, cosmeticEnabled: enabled }));
      showToast(
        enabled
          ? 'Stylo cosmetic ad-container hiding enabled.'
          : 'Stylo cosmetic filtering paused — ad placeholders visible.'
      );
    },
    [showToast]
  );

  const handleToggleSiteShield = useCallback(
    (domain: string, enabled: boolean) => {
      const normalized = domain.toLowerCase();
      const nextDisabled = enabled
        ? disabledSites.filter((d) => d !== normalized)
        : Array.from(new Set([...disabledSites, normalized]));

      setDisabledSites(nextDisabled);
      recordPageTelemetry(
        activeTab.id,
        activeWorkspace.id,
        activeTab.url,
        rules,
        settings,
        nextDisabled
      );
      showToast(
        enabled
          ? `Privacy Shield re-enabled for ${normalized}.`
          : `Privacy Shield paused for ${normalized} (saved to redb).`
      );
    },
    [
      activeTab.id,
      activeTab.url,
      activeWorkspace.id,
      disabledSites,
      recordPageTelemetry,
      rules,
      settings,
      showToast,
    ]
  );

  const handleAddRule = useCallback(
    (raw: string) => {
      const newRule: FilterRule = {
        id: `custom-${Date.now()}`,
        raw,
        listName: 'Custom',
        enabled: true,
        kind: classifyRuleKind(raw),
      };
      const nextRules = [newRule, ...rules];
      setRules(nextRules);
      recordPageTelemetry(
        activeTab.id,
        activeWorkspace.id,
        activeTab.url,
        nextRules,
        settings,
        disabledSites
      );
      showToast(`Added custom ${newRule.kind} rule: ${raw}`);
    },
    [
      activeTab.id,
      activeTab.url,
      activeWorkspace.id,
      disabledSites,
      recordPageTelemetry,
      rules,
      settings,
      showToast,
    ]
  );

  const handleToggleRule = useCallback((ruleId: string) => {
    setRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r))
    );
  }, []);

  const handleDeleteRule = useCallback(
    (ruleId: string) => {
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      showToast('Removed filter rule.');
    },
    [showToast]
  );

  const handleRefreshLists = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      lastFilterSync: `Synced ${formatNowTime()}`,
    }));
    showToast('Refreshed EasyList and EasyPrivacy filter definitions.');
  }, [showToast]);

  const handleEmitTestEvent = useCallback(
    (ev: Omit<BlockedEvent, 'id' | 'timestamp'>) => {
      setTelemetry((prev) =>
        [
          {
            ...ev,
            id: `lab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: formatNowTime(),
          },
          ...prev,
        ].slice(0, 180)
      );
      showToast(
        ev.action === 'blocked'
          ? `Blocked event emitted for ${extractDomain(ev.requestUrl)}.`
          : `Allowed event recorded for ${extractDomain(ev.requestUrl)}.`
      );
    },
    [showToast]
  );

  const handleClearWorkspaceCookies = useCallback(
    (workspaceId: string) => {
      updateWorkspace(workspaceId, (ws) => ({ ...ws, cookies: [] }));
      showToast('Cleared isolated workspace CookieJar.');
    },
    [showToast, updateWorkspace]
  );

  const handleResetDefaults = useCallback(() => {
    setRules(DEFAULT_FILTER_RULES);
    setDisabledSites([]);
    setSettings(DEFAULT_SETTINGS);
    setWorkspaces(INITIAL_WORKSPACES);
    setActiveWorkspaceId('ws-dev');
    setRoadmap(INITIAL_ROADMAP);
    showToast('Restored default EasyList rules, workspaces, and redb tables.');
  }, [showToast]);

  const handleToggleMilestone = useCallback((id: string) => {
    setRoadmap((prev) =>
      prev.map((m) => (m.id === id ? { ...m, completed: !m.completed } : m))
    );
  }, []);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K, Alt+L, Alt+N, Alt+S)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setView('browser');
        setTimeout(() => {
          omniboxInputRef.current?.focus();
          omniboxInputRef.current?.select();
        }, 20);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setView('browser');
        handleCreateTab();
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setView('browser');
        handleToggleSplitScreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCreateTab, handleToggleSplitScreen]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0C0E12] text-[#F1F4F9]">
      {/* Strict 3-Zone Top Studio Header */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-8 border-b border-[#252A36] bg-[#14171E] px-5">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => setView('browser')}
          className="text-base font-semibold tracking-tight text-[#F1F4F9] hover:text-[#D95D39] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          RustEdge
        </button>

        {/* Zone 2: Clean Single-Line Mode Navigation */}
        <nav className="flex items-center gap-6 text-xs font-medium">
          {(
            [
              { id: 'browser', label: 'Browser' },
              { id: 'shield-lab', label: 'Shield Lab' },
              { id: 'rust-workspace', label: 'Rust Workspace' },
            ] as const
          ).map((navItem) => {
            const active = view === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setView(navItem.id)}
                className={`relative py-3.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#F1F4F9]'
                    : 'text-[#98A2B3] hover:text-[#F1F4F9]'
                }`}
              >
                <span>{navItem.label}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#D95D39]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="flex items-center gap-2 rounded-md border border-[#252A36] bg-[#1A1E28] px-3 py-1.5 text-xs font-medium text-[#F1F4F9] hover:border-[#D95D39] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Command className="h-3.5 w-3.5 text-[#D95D39]" />
            <span>Commands</span>
            <span className="hidden sm:inline font-mono text-[11px] text-[#667085]">
              Ctrl+K
            </span>
          </button>
        </div>
      </header>

      {/* Main Active Studio View */}
      {view === 'browser' && (
        <BrowserWorkspace
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          sidebarCollapsed={sidebarCollapsed}
          rules={rules}
          settings={settings}
          disabledSites={disabledSites}
          omniboxInputRef={omniboxInputRef}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
          onSelectWorkspace={handleSelectWorkspace}
          onCreateWorkspace={handleCreateWorkspace}
          onSelectTab={handleSelectTab}
          onCreateTab={handleCreateTab}
          onCloseTab={handleCloseTab}
          onToggleTabCollapse={handleToggleTabCollapse}
          onNavigateTab={handleNavigateTab}
          onHistoryStep={handleHistoryStep}
          onReloadTab={handleReloadTab}
          onToggleReaderMode={handleToggleReaderMode}
          onToggleSplitScreen={handleToggleSplitScreen}
          onUpdateSplitRatio={handleUpdateSplitRatio}
          onToggleGlobalShield={handleToggleGlobalShield}
          onToggleCosmeticShield={handleToggleCosmeticShield}
          onToggleSiteShield={handleToggleSiteShield}
          onOpenShieldLab={() => setView('shield-lab')}
          onToast={showToast}
        />
      )}

      {view === 'shield-lab' && (
        <ShieldLabView
          rules={rules}
          settings={settings}
          disabledSites={disabledSites}
          telemetry={telemetry}
          workspaces={workspaces}
          onAddRule={handleAddRule}
          onToggleRule={handleToggleRule}
          onDeleteRule={handleDeleteRule}
          onRefreshLists={handleRefreshLists}
          onToggleGlobal={handleToggleGlobalShield}
          onToggleCosmetic={handleToggleCosmeticShield}
          onToggleSite={handleToggleSiteShield}
          onClearTelemetry={() => setTelemetry([])}
          onEmitTestEvent={handleEmitTestEvent}
          onClearWorkspaceCookies={handleClearWorkspaceCookies}
          onResetDefaults={handleResetDefaults}
        />
      )}

      {view === 'rust-workspace' && (
        <RustWorkspaceView
          roadmap={roadmap}
          onToggleMilestone={handleToggleMilestone}
          onToast={showToast}
        />
      )}

      {/* Keyboard-Driven Command Palette */}
      <CommandPalette
        open={commandOpen}
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        activeDomain={activeDomain}
        settings={settings}
        disabledSites={disabledSites}
        onClose={() => setCommandOpen(false)}
        onSwitchView={setView}
        onSelectWorkspace={handleSelectWorkspace}
        onJumpToTab={handleJumpToTab}
        onCreateTab={() => handleCreateTab()}
        onNavigateActive={(url) => handleNavigateTab(activeTab.id, url)}
        onToggleSplitScreen={handleToggleSplitScreen}
        onToggleReaderMode={() => handleToggleReaderMode(activeTab.id)}
        onToggleGlobalShield={() => handleToggleGlobalShield(!settings.globalEnabled)}
        onToggleSiteShield={() =>
          handleToggleSiteShield(activeDomain, disabledSites.includes(activeDomain))
        }
      />

      {/* Action Completion Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 rounded-md border border-[#32394A] bg-[#1A1E28] px-4 py-2.5 text-xs text-[#F1F4F9] shadow-xl shadow-black/50"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
