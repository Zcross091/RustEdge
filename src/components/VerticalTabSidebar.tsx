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
      <aside className="flex w-12 shrink-0 flex-col items-center justify-between border-r border-[#252A36] bg-[#14171E] py-2.5">
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>

          <div className="h-px w-6 bg-[#252A36] my-1" />

          {activeWorkspace.tabs.map((tab) => {
            const active = tab.id === activeWorkspace.activeTabId;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                title={tab.title}
                className={`flex h-8 w-8 items-center justify-center rounded-md font-mono text-[11px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1A1E28] text-[#F1F4F9] ring-1 ring-[#D95D39]'
                    : 'text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9]'
                }`}
              >
                {extractDomain(tab.url).slice(0, 2).toUpperCase()}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onCreateTab}
          aria-label="New tab"
          className="flex h-8 w-8 items-center justify-center rounded-md text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] cursor-pointer"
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
        className={`group flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors ${
          isPrimary
            ? 'bg-[#1A1E28] text-[#F1F4F9]'
            : isSplit
              ? 'bg-[#1A1E28]/50 text-[#D0D6E0]'
              : 'text-[#98A2B3] hover:bg-[#1A1E28]/50 hover:text-[#F1F4F9]'
        }`}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggleTabCollapse(tab.id)}
            aria-label="Toggle tab group"
            className="p-0.5 text-[#667085] hover:text-[#F1F4F9] cursor-pointer"
          >
            {tab.collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        ) : shieldOn ? (
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
        ) : (
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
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
            className="rounded p-0.5 text-[#667085] opacity-0 group-hover:opacity-100 hover:text-[#F1F4F9] cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  return (
    <aside className="flex w-[228px] shrink-0 flex-col border-r border-[#252A36] bg-[#14171E]">
      {/* Workspaces Row */}
      <div className="border-b border-[#252A36] px-2.5 py-2.5">
        <div className="flex items-center justify-between gap-1">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => onSelectWorkspace(ws.id)}
                className={`rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  ws.id === activeWorkspace.id
                    ? 'bg-[#D95D39] text-white'
                    : 'text-[#98A2B3] hover:bg-[#1A1E28] hover:text-[#F1F4F9]'
                }`}
              >
                {ws.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCreatingWs((v) => !v)}
              aria-label="New workspace"
              className="rounded p-1 text-[#667085] hover:bg-[#1A1E28] hover:text-[#F1F4F9] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="rounded p-1 text-[#667085] hover:bg-[#1A1E28] hover:text-[#F1F4F9] shrink-0 cursor-pointer"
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
              placeholder="Workspace..."
              autoFocus
              className="min-w-0 flex-1 rounded border border-[#32394A] bg-[#0C0E12] px-2 py-1 text-xs text-[#F1F4F9] placeholder-[#667085] focus:border-[#D95D39] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded bg-[#D95D39] px-2 py-1 text-xs font-medium text-white cursor-pointer"
            >
              Add
            </button>
          </form>
        )}
      </div>

      {/* Vertical Tabs */}
      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {rootTabs.map((tab) => {
          const children = childrenByParent.get(tab.id) ?? [];
          const hasChildren = children.length > 0;
          return (
            <div key={tab.id}>
              {renderTabRow(tab, hasChildren)}
              {hasChildren && !tab.collapsed && (
                <div className="mt-0.5 ml-3.5 space-y-0.5 border-l border-[#252A36] pl-2">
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
      <div className="border-t border-[#252A36] p-2">
        <button
          type="button"
          onClick={onCreateTab}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[#98A2B3] hover:bg-[#1A1E28] hover:text-[#F1F4F9] transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5 text-[#D95D39]" />
          <span>New Tab</span>
        </button>
      </div>
    </aside>
  );
};
