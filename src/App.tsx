import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Command } from 'lucide-react';
import {
  AppView,
  BlockedEvent,
  FilterRule,
  ShieldSettings,
  Workspace,
} from './types/browser';
import { DEFAULT_FILTER_RULES } from './data/defaultFilters';
import { INITIAL_WORKSPACES, resolveSimulatedPage } from './data/simulatedSites';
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
  workspaces: 'rustedge_workspaces_v2',
  settings: 'rustedge_shield_settings_v2',
  disabledSites: 'rustedge_disabled_sites_v2',
  rules: 'rustedge_filter_rules_v2',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function nowStamp(): string {
  return new Date().toTimeString().slice(0, 8);
}

const DEFAULT_SETTINGS: ShieldSettings = {
  globalEnabled: true,
  cosmeticEnabled: true,
  lastFilterSync: 'Local',
};

export default function App() {
  const [view, setView] = useState<AppView>('browser');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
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

  const recordTelemetry = useCallback(
    (
      tabId: number,
      workspaceId: string,
      url: string,
      curRules: FilterRule[],
      curSettings: ShieldSettings,
      curDisabled: string[]
    ) => {
      const page = resolveSimulatedPage(url);
      const time = nowStamp();
      const events: BlockedEvent[] = page.resources.map((res, idx) => {
        const match = checkNetworkRequest(
          res.url,
          page.url,
          res.type,
          curRules,
          curSettings,
          curDisabled
        );
        return {
          id: `${Date.now()}-${tabId}-${idx}`,
          timestamp: time,
          tabId,
          workspaceId,
          requestUrl: res.url,
          sourceDomain: page.domain,
          requestType: res.type,
          matchedFilter: match.matchedFilter,
          action: match.blocked ? 'blocked' : 'allowed',
          reason: match.reason,
        };
      });
      setTelemetry((prev) => [...events.reverse(), ...prev].slice(0, 100));
    },
    []
  );

  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current) return;
    seededRef.current = true;
    recordTelemetry(
      activeTab.id,
      activeWorkspace.id,
      activeTab.url,
      rules,
      settings,
      disabledSites
    );
  }, [activeTab.id, activeTab.url, activeWorkspace.id, disabledSites, recordTelemetry, rules, settings]);

  const updateWorkspace = useCallback(
    (workspaceId: string, updater: (ws: Workspace) => Workspace) => {
      setWorkspaces((prev) => prev.map((ws) => (ws.id === workspaceId ? updater(ws) : ws)));
    },
    []
  );

  const handleCreateWorkspace = useCallback((name: string) => {
    const id = `ws-${Date.now()}`;
    const tabId = Date.now();
    const page = resolveSimulatedPage('https://docs.servo.org/architecture');
    setWorkspaces((prev) => [
      ...prev,
      {
        id,
        name,
        accent: '#D95D39',
        activeTabId: tabId,
        splitTabId: null,
        splitRatio: 0.5,
        tabs: [
          {
            id: tabId,
            title: page.title,
            url: page.url,
            history: [page.url],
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
    const page = resolveSimulatedPage('https://news.rustwire.dev/servo-webrender-2026');
    updateWorkspace(activeWorkspace.id, (ws) => ({
      ...ws,
      activeTabId: nextId,
      tabs: [
        ...ws.tabs,
        {
          id: nextId,
          title: page.title,
          url: page.url,
          history: [page.url],
          historyIndex: 0,
          readerMode: false,
          lastEvaluatedAt: Date.now(),
        },
      ],
    }));
    recordTelemetry(nextId, activeWorkspace.id, page.url, rules, settings, disabledSites);
    setTimeout(() => {
      omniboxInputRef.current?.focus();
      omniboxInputRef.current?.select();
    }, 20);
  }, [activeWorkspace.id, disabledSites, recordTelemetry, rules, settings, updateWorkspace]);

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
      const page = resolveSimulatedPage(url);
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) => {
          if (t.id !== tabId) return t;
          const history = [...t.history.slice(0, t.historyIndex + 1), page.url];
          return {
            ...t,
            title: page.title,
            url: page.url,
            history,
            historyIndex: history.length - 1,
            lastEvaluatedAt: Date.now(),
          };
        }),
      }));
      recordTelemetry(tabId, activeWorkspace.id, page.url, rules, settings, disabledSites);
    },
    [activeWorkspace.id, disabledSites, recordTelemetry, rules, settings, updateWorkspace]
  );

  const handleHistoryStep = useCallback(
    (tabId: number, delta: -1 | 1) => {
      const tab = activeWorkspace.tabs.find((t) => t.id === tabId);
      if (!tab) return;
      const nextIndex = tab.historyIndex + delta;
      if (nextIndex < 0 || nextIndex >= tab.history.length) return;
      const page = resolveSimulatedPage(tab.history[nextIndex]);
      updateWorkspace(activeWorkspace.id, (ws) => ({
        ...ws,
        tabs: ws.tabs.map((t) =>
          t.id === tabId
            ? { ...t, title: page.title, url: page.url, historyIndex: nextIndex }
            : t
        ),
      }));
      recordTelemetry(tabId, activeWorkspace.id, page.url, rules, settings, disabledSites);
    },
    [activeWorkspace.id, activeWorkspace.tabs, disabledSites, recordTelemetry, rules, settings, updateWorkspace]
  );

  const handleReloadTab = useCallback(
    (tabId: number) => {
      const tab = activeWorkspace.tabs.find((t) => t.id === tabId);
      if (!tab) return;
      recordTelemetry(tabId, activeWorkspace.id, tab.url, rules, settings, disabledSites);
    },
    [activeWorkspace.id, activeWorkspace.tabs, disabledSites, recordTelemetry, rules, settings]
  );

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
      const page = resolveSimulatedPage('https://docs.servo.org/architecture');
      return {
        ...ws,
        splitTabId: newId,
        tabs: [
          ...ws.tabs,
          {
            id: newId,
            title: page.title,
            url: page.url,
            history: [page.url],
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
      const next = { ...settings, globalEnabled: enabled };
      setSettings(next);
      recordTelemetry(activeTab.id, activeWorkspace.id, activeTab.url, rules, next, disabledSites);
    },
    [activeTab.id, activeTab.url, activeWorkspace.id, disabledSites, recordTelemetry, rules, settings]
  );

  const handleToggleSiteShield = useCallback(
    (domain: string, enabled: boolean) => {
      const normalized = domain.toLowerCase();
      const nextDisabled = enabled
        ? disabledSites.filter((d) => d !== normalized)
        : Array.from(new Set([...disabledSites, normalized]));
      setDisabledSites(nextDisabled);
      recordTelemetry(activeTab.id, activeWorkspace.id, activeTab.url, rules, settings, nextDisabled);
    },
    [activeTab.id, activeTab.url, activeWorkspace.id, disabledSites, recordTelemetry, rules, settings]
  );

  const handleAddRule = useCallback(
    (raw: string) => {
      const nextRules: FilterRule[] = [
        {
          id: `custom-${Date.now()}`,
          raw,
          listName: 'Custom',
          enabled: true,
          kind: classifyRuleKind(raw),
        },
        ...rules,
      ];
      setRules(nextRules);
      recordTelemetry(activeTab.id, activeWorkspace.id, activeTab.url, nextRules, settings, disabledSites);
    },
    [activeTab.id, activeTab.url, activeWorkspace.id, disabledSites, recordTelemetry, rules, settings]
  );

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
    <div className="flex h-screen flex-col overflow-hidden bg-[#0C0E12] text-[#F1F4F9]">
      {/* 3-Zone Header */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-8 border-b border-[#252A36] bg-[#14171E] px-4">
        <button
          type="button"
          onClick={() => setView('browser')}
          className="text-sm font-semibold tracking-tight text-[#F1F4F9] hover:text-[#D95D39] whitespace-nowrap shrink-0 cursor-pointer"
        >
          ServoShield
        </button>

        <nav className="flex items-center gap-6 text-xs font-medium">
          {(
            [
              { id: 'browser', label: 'Blocker Demo' },
              { id: 'shield-lab', label: 'Shield Lab' },
              { id: 'rust-workspace', label: 'Release Crate' },
            ] as const
          ).map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`relative py-3 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-[#F1F4F9]' : 'text-[#98A2B3] hover:text-[#F1F4F9]'
                }`}
              >
                {item.label}
                {active && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#D95D39]" />}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="flex items-center gap-1.5 rounded border border-[#252A36] bg-[#1A1E28] px-2.5 py-1 text-xs text-[#98A2B3] hover:border-[#D95D39] hover:text-[#F1F4F9] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Command className="h-3 w-3 text-[#D95D39]" />
          <span className="font-mono text-[11px]">Ctrl+K</span>
        </button>
      </header>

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
          onSelectWorkspace={setActiveWorkspaceId}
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
          onClearTelemetry={() => setTelemetry([])}
        />
      )}

      {view === 'rust-workspace' && <RustWorkspaceView />}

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
