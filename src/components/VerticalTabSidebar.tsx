import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrowserTab, ShieldSettings, Workspace } from '../types/browser';
import { extractDomain, isShieldActiveForDomain } from '../engine/adblockEngine';

interface VerticalTabSidebarProps {
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  collapsed: boolean;
  settings: ShieldSettings;
  disabledSites: string[];
  onToggleCollapse: () => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string) => void;
  onSelectTab: (tabId: number) => void;
  onCreateTab: () => void;
  onCloseTab: (tabId: number) => void;
  onToggleTabCollapse: (tabId: number) => void;
}

export const VerticalTabSidebar: React.FC<VerticalTabSidebarProps> = ({
  workspaces,
  activeWorkspace,
  collapsed,
  settings,
  disabledSites,
  onToggleCollapse,
  onSelectWorkspace,
  onCreateWorkspace,
  onSelectTab,
  onCreateTab,
  onCloseTab,
  onToggleTabCollapse,
}) => {
  const [creatingWs, setCreatingWs] = useState(false);
  const [wsName, setWsName] = useState('');

  const rootTabs = activeWorkspace.tabs.filter(
    (t) => !t.parentId || !activeWorkspace.tabs.some((p) => p.id === t.parentId)
  );
  const childrenByParent = new Map<number, BrowserTab[]>();
  for (const tab of activeWorkspace.tabs) {
    if (tab.parentId && activeWorkspace.tabs.some((p) => p.id === tab.parentId)) {
      const list = childrenByParent.get(tab.parentId) ?? [];
      list.push(tab);
      childrenByParent.set(tab.parentId, list);
    }
  }

  const handleWsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = wsName.trim();
    if (!trimmed) return;
    onCreateWorkspace(trimmed);
    setWsName('');
    setCreatingWs(false);
  };

  if (collapsed) {
    return (
      <aside className="flex w-11 shrink-0 flex-col items-center justify-between rounded-[10px] border border-[#3A3A3A] bg-[#2B2B2B] py-2">
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand vertical tabs"
            title="Expand vertical tabs"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#C5C5C5] hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>

          <div className="h-px w-5 bg-white/10 my-1" />

          {activeWorkspace.tabs.map((tab) => {
            const active = tab.id === activeWorkspace.activeTabId;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                title={tab.title}
                className={`relative flex h-8 w-8 items-center justify-center rounded-md font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3A3A3A] text-white'
                    : 'text-[#C5C5C5] hover:bg-white/8 hover:text-white'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-[#4CC2FF]" />
                )}
                {extractDomain(tab.url).slice(0, 2).toUpperCase()}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onCreateTab}
          aria-label="New tab"
          title="New tab"
          className="flex h-8 w-8 items-center justify-center rounded-md text-[#C5C5C5] hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
        >
          <Plus className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  const renderTabRow = (tab: BrowserTab, hasChildren: boolean) => {
    const domain = extractDomain(tab.url);
    const shieldOn = isShieldActiveForDomain(domain, settings, disabledSites);
    const isPrimary = tab.id === activeWorkspace.activeTabId;
    const isSplit = tab.id === activeWorkspace.splitTabId;

    return (
      <div
        className={`group relative flex items-center gap-2 rounded-md px-2.5 py-1.5 transition-colors ${
          isPrimary
            ? 'bg-[#383838] text-white shadow-sm'
            : isSplit
              ? 'bg-white/6 text-[#E0E0E0]'
              : 'text-[#C5C5C5] hover:bg-white/8 hover:text-white'
        }`}
      >
        {isPrimary && (
          <span className="absolute left-0.5 top-1.5 bottom-1.5 w-[3px] rounded-full bg-[#4CC2FF]" />
        )}
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggleTabCollapse(tab.id)}
            aria-label="Toggle tab group"
            className="p-0.5 text-[#8E8E8E] hover:text-white cursor-pointer"
          >
            {tab.collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        ) : shieldOn ? (
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#3CCB7F]" />
        ) : (
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#FCE100]" />
        )}

        <button
          type="button"
          onClick={() => onSelectTab(tab.id)}
          className="min-w-0 flex-1 text-left cursor-pointer"
        >
          <p className="truncate text-xs font-medium">{tab.title}</p>
        </button>

        {activeWorkspace.tabs.length > 1 && (
          <button
            type="button"
            onClick={() => onCloseTab(tab.id)}
            aria-label="Close tab"
            className="rounded-full p-0.5 text-[#8E8E8E] opacity-0 group-hover:opacity-100 hover:bg-white/10 hover:text-white cursor-pointer transition-opacity"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  return (
    <aside className="flex w-[236px] shrink-0 flex-col rounded-[10px] border border-[#3A3A3A] bg-[#2B2B2B]">
      {/* Workspaces Row */}
      <div className="border-b border-white/6 px-2.5 py-2">
        <div className="flex items-center justify-between gap-1">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => onSelectWorkspace(ws.id)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  ws.id === activeWorkspace.id
                    ? 'bg-[#0078D4] text-white'
                    : 'text-[#C5C5C5] hover:bg-white/10 hover:text-white'
                }`}
              >
                {ws.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCreatingWs((v) => !v)}
              aria-label="New workspace"
              title="New workspace"
              className="rounded-full p-1 text-[#8E8E8E] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse vertical tabs"
            title="Collapse vertical tabs"
            className="rounded-md p-1 text-[#8E8E8E] hover:bg-white/10 hover:text-white shrink-0 cursor-pointer"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>

        {creatingWs && (
          <form onSubmit={handleWsSubmit} className="mt-2 flex gap-1.5">
            <input
              type="text"
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="Workspace name..."
              autoFocus
              className="min-w-0 flex-1 rounded-md border border-[#3A3A3A] bg-[#1B1B1B] px-2 py-1 text-xs text-white placeholder-[#8E8E8E] focus:border-[#4CC2FF] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-[#0078D4] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#1084DD] cursor-pointer"
            >
              Add
            </button>
          </form>
        )}
      </div>

      {/* Vertical Tabs */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {rootTabs.map((tab) => {
          const children = childrenByParent.get(tab.id) ?? [];
          const hasChildren = children.length > 0;
          return (
            <div key={tab.id}>
              {renderTabRow(tab, hasChildren)}
              {hasChildren && !tab.collapsed && (
                <div className="mt-0.5 ml-3.5 space-y-0.5 border-l border-white/12 pl-2">
                  {children.map((child) => (
                    <div key={child.id}>{renderTabRow(child, false)}</div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* New Tab */}
      <div className="border-t border-white/6 p-1.5">
        <button
          type="button"
          onClick={onCreateTab}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[#C5C5C5] hover:bg-white/8 hover:text-white transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5 text-[#4CC2FF]" />
          <span>New tab</span>
        </button>
      </div>
    </aside>
  );
};
