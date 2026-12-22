import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Code2,
  Columns2,
  Compass,
  FolderKanban,
  Plus,
  Search,
  Shield,
  X,
} from 'lucide-react';
import { AppView, ShieldSettings, Workspace } from '../types/browser';
import { FAVORITE_SITES } from '../data/sites';
import { extractDomain } from '../engine/adblockEngine';

interface CommandPaletteProps {
  open: boolean;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  activeDomain: string;
  settings: ShieldSettings;
  disabledSites: string[];
  onClose: () => void;
  onSwitchView: (view: AppView) => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onJumpToTab: (workspaceId: string, tabId: number) => void;
  onCreateTab: () => void;
  onNavigateActive: (url: string) => void;
  onToggleSplitScreen: () => void;
  onToggleReaderMode: () => void;
  onToggleGlobalShield: () => void;
  onToggleSiteShield: () => void;
}

interface PaletteItem {
  id: string;
  group: 'Actions' | 'Workspaces' | 'Open Tabs' | 'Destinations';
  label: string;
  detail: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  workspaces,
  activeWorkspace,
  activeDomain,
  settings,
  disabledSites,
  onClose,
  onSwitchView,
  onSelectWorkspace,
  onJumpToTab,
  onCreateTab,
  onNavigateActive,
  onToggleSplitScreen,
  onToggleReaderMode,
  onToggleGlobalShield,
  onToggleSiteShield,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const siteEnabled = !disabledSites.includes(activeDomain);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [
      {
        id: 'act-new-tab',
        group: 'Actions',
        label: 'New Tab in Current Workspace',
        detail: `${activeWorkspace.name} workspace`,
        icon: <Plus className="h-3.5 w-3.5 text-[#4CC2FF]" />,
        run: () => {
          onSwitchView('browser');
          onCreateTab();
        },
      },
      {
        id: 'act-split',
        group: 'Actions',
        label: activeWorkspace.splitTabId
          ? 'Close Split-Screen Viewport'
          : 'Open Native Split-Screen Viewport',
        detail: 'Compare two engine-rendered pages side by side',
        icon: <Columns2 className="h-3.5 w-3.5 text-[#98A2B3]" />,
        run: () => {
          onSwitchView('browser');
          onToggleSplitScreen();
        },
      },
      {
        id: 'act-reader',
        group: 'Actions',
        label: 'Toggle Reader Mode',
        detail: activeDomain,
        icon: <BookOpen className="h-3.5 w-3.5 text-[#98A2B3]" />,
        run: () => {
          onSwitchView('browser');
          onToggleReaderMode();
        },
      },
      {
        id: 'act-site-shield',
        group: 'Actions',
        label: siteEnabled
          ? `Pause Privacy Shield on ${activeDomain}`
          : `Re-enable Privacy Shield on ${activeDomain}`,
        detail: 'Pauses filtering for this domain in the Rust engine',
        icon: <Shield className="h-3.5 w-3.5 text-[#3CCB7F]" />,
        run: onToggleSiteShield,
      },
      {
        id: 'act-global-shield',
        group: 'Actions',
        label: settings.globalEnabled
          ? 'Disable Global Privacy Shield'
          : 'Enable Global Privacy Shield',
        detail: 'Master adblock-rust switch',
        icon: <Shield className="h-3.5 w-3.5 text-[#FCE100]" />,
        run: onToggleGlobalShield,
      },
      {
        id: 'view-browser',
        group: 'Actions',
        label: 'Switch to Browser Shell',
        detail: 'Browse websites through the Rust privacy engine',
        icon: <Compass className="h-3.5 w-3.5 text-[#98A2B3]" />,
        run: () => onSwitchView('browser'),
      },
      {
        id: 'view-lab',
        group: 'Actions',
        label: 'Switch to Shield Lab',
        detail: 'Rule tester, filter rules & redb store',
        icon: <Shield className="h-3.5 w-3.5 text-[#4CC2FF]" />,
        run: () => onSwitchView('shield-lab'),
      },
      {
        id: 'view-rust',
        group: 'Actions',
        label: 'Switch to Release Crate',
        detail: 'README, privacy-shield crate, example & tests',
        icon: <Code2 className="h-3.5 w-3.5 text-[#4CC2FF]" />,
        run: () => onSwitchView('rust-workspace'),
      },
    ];

    // Workspaces
    for (const ws of workspaces) {
      list.push({
        id: `ws-${ws.id}`,
        group: 'Workspaces',
        label: `Switch Workspace: ${ws.name}`,
        detail: `${ws.tabs.length} tabs · ${ws.cookies.length} isolated cookies`,
        icon: <FolderKanban className="h-3.5 w-3.5 text-[#98A2B3]" />,
        run: () => {
          onSwitchView('browser');
          onSelectWorkspace(ws.id);
        },
      });
    }

    // Open Tabs across all workspaces
    for (const ws of workspaces) {
      for (const tab of ws.tabs) {
        list.push({
          id: `tab-${ws.id}-${tab.id}`,
          group: 'Open Tabs',
          label: tab.title,
          detail: `${ws.name} · ${extractDomain(tab.url)}`,
          icon: <Compass className="h-3.5 w-3.5 text-[#667085]" />,
          run: () => {
            onSwitchView('browser');
            onJumpToTab(ws.id, tab.id);
          },
        });
      }
    }

    // Destinations
    for (const site of FAVORITE_SITES) {
      list.push({
        id: `dest-${site.url}`,
        group: 'Destinations',
        label: `Navigate to ${site.domain}`,
        detail: site.title,
        icon: <Compass className="h-3.5 w-3.5 text-[#667085]" />,
        run: () => {
          onSwitchView('browser');
          onNavigateActive(site.url);
        },
      });
    }

    return list;
  }, [
    workspaces,
    activeWorkspace,
    activeDomain,
    settings.globalEnabled,
    siteEnabled,
    onSwitchView,
    onSelectWorkspace,
    onJumpToTab,
    onCreateTab,
    onNavigateActive,
    onToggleSplitScreen,
    onToggleReaderMode,
    onToggleGlobalShield,
    onToggleSiteShield,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filtered.length > 0 ? (prev + 1) % filtered.length : 0
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      filtered[selectedIndex].run();
      onClose();
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[12vh] backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-label="Command Palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl overflow-hidden rounded-xl border border-[#3A3A3A] bg-[#2B2B2B] shadow-2xl shadow-black/75"
      >
        <div className="flex items-center gap-2.5 border-b border-white/8 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#4CC2FF]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to tab, workspace, shield toggle, or view..."
            className="flex-1 bg-transparent text-sm text-white placeholder-[#8E8E8E] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Palette"
            className="rounded-full p-1 text-[#8E8E8E] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#8E8E8E]">
              No matching commands or tabs for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.run();
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                    selected ? 'bg-[#383838] text-white' : 'text-[#E0E0E0]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium">{item.label}</p>
                      <p className="truncate text-[11px] text-[#8E8E8E]">{item.detail}</p>
                    </div>
                  </div>
                  <span className="text-[11px] text-[#8E8E8E] shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/8 bg-[#242424] px-4 py-2 text-[11px] text-[#8E8E8E]">
          <span>Arrow keys to navigate · Enter to run</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
};
