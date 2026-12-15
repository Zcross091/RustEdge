import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrowserTab, FilterRule, ShieldSettings, Workspace } from '../types/browser';
import { resolveSimulatedPage } from '../data/simulatedSites';
import {
  checkNetworkRequest,
  extractDomain,
  isShieldActiveForDomain,
} from '../engine/adblockEngine';

interface VerticalTabSidebarProps {
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  collapsed: boolean;
  rules: FilterRule[];
  settings: ShieldSettings;
  disabledSites: string[];
  onToggleCollapse: () => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string) => void;
  onSelectTab: (tabId: number) => void;
  onCreateTab: (parentId?: number) => void;
  onCloseTab: (tabId: number) => void;
  onToggleTabCollapse: (tabId: number) => void;
  onInspectCookies: () => void;
}

export const VerticalTabSidebar: React.FC<VerticalTabSidebarProps> = ({
  workspaces,
  activeWorkspace,
  collapsed,
  rules,
  settings,
  disabledSites,
  onToggleCollapse,
  onSelectWorkspace,
  onCreateWorkspace,
  onSelectTab,
  onCreateTab,
  onCloseTab,
  onToggleTabCollapse,
  onInspectCookies,
}) => {
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');

  const getTabShieldMeta = (tab: BrowserTab) => {
    const page = resolveSimulatedPage(tab.url);
    const active = isShieldActiveForDomain(page.domain, settings, disabledSites);
    const blockedCount = page.resources.filter(
      (res) =>
        checkNetworkRequest(res.url, page.url, res.type, rules, settings, disabledSites)
          .blocked
    ).length;
    return { active, blockedCount, domain: extractDomain(tab.url) };
  };

  // Build ordered parent/child tree rows
  const rootTabs = activeWorkspace.tabs.filter(
    (t) => !t.parentId || !activeWorkspace.tabs.some((p) => p.id === t.parentId)
  );
  const childrenByParent = new Map<number, BrowserTab[]>();
  for (const tab of activeWorkspace.tabs) {
    if (tab.parentId && activeWorkspace.tabs.some((p) => p.id === tab.parentId)) {
      const existing = childrenByParent.get(tab.parentId) ?? [];
      existing.push(tab);
      childrenByParent.set(tab.parentId, existing);
    }
  }

  const handleWorkspaceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWorkspaceName.trim();
    if (!trimmed) return;
    onCreateWorkspace(trimmed);
    setNewWorkspaceName('');
    setCreatingWorkspace(false);
  };

  if (collapsed) {
    return (
      <aside className="flex w-14 shrink-0 flex-col items-center justify-between border-r border-[#252A36] bg-[#14171E] py-3">
        <div className="flex flex-col items-center gap-2 w-full px-1.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand Vertical Tabs"
            aria-label="Expand Vertical Tabs"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>

          <div className="h-px w-7 bg-[#252A36] my-1" />

          {workspaces.map((ws) => {
            const isCurrent = ws.id === activeWorkspace.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => onSelectWorkspace(ws.id)}
                title={`Workspace: ${ws.name}`}
                className={`flex h-8 w-8 items-center justify-center rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-[#D95D39] text-white'
                    : 'bg-[#1A1E28] text-[#98A2B3] hover:text-[#F1F4F9]'
                }`}
              >
                {ws.name.slice(0, 1).toUpperCase()}
              </button>
            );
          })}

          <div className="h-px w-7 bg-[#252A36] my-1" />

          {activeWorkspace.tabs.map((tab) => {
            const isSelected = tab.id === activeWorkspace.activeTabId;
            const isSplit = tab.id === activeWorkspace.splitTabId;
            const { active } = getTabShieldMeta(tab);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                title={tab.title}
                className={`relative flex h-8 w-8 items-center justify-center rounded-md text-xs font-mono transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#1A1E28] text-[#F1F4F9] ring-1 ring-[#D95D39]'
                    : isSplit
                      ? 'bg-[#1A1E28] text-[#D0D6E0] ring-1 ring-[#3A4256]'
                      : 'text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9]'
                }`}
              >
                <span>{extractDomain(tab.url).slice(0, 2).toUpperCase()}</span>
                <span className="sr-only">{active ? 'Shield active' : 'Shield paused'}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onCreateTab()}
          title="New Tab"
          aria-label="New Tab"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[#252A36] text-[#98A2B3] hover:border-[#D95D39] hover:text-[#F1F4F9] transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="flex w-[256px] shrink-0 flex-col border-r border-[#252A36] bg-[#14171E]">
      {/* Workspaces Switcher Header */}
      <div className="border-b border-[#252A36] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-[#98A2B3]">Workspaces</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCreatingWorkspace((v) => !v)}
              title="New Isolated Workspace"
              aria-label="New Isolated Workspace"
              className="rounded p-1 text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse Sidebar"
              aria-label="Collapse Sidebar"
              className="rounded p-1 text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9] transition-colors cursor-pointer"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Workspace Segmented Selector */}
        <div className="flex flex-wrap gap-1">
          {workspaces.map((ws) => {
            const isCurrent = ws.id === activeWorkspace.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => onSelectWorkspace(ws.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isCurrent
                    ? 'bg-[#D95D39] text-white'
                    : 'bg-[#1A1E28] text-[#98A2B3] hover:bg-[#212633] hover:text-[#F1F4F9]'
                }`}
              >
                {ws.name}
              </button>
            );
          })}
        </div>

        {creatingWorkspace && (
          <form onSubmit={handleWorkspaceSubmit} className="mt-2.5 flex gap-1.5">
            <input
              type="text"
              value={newWorkspaceName}
              onChange={(e) => setNewWorkspaceName(e.target.value)}
              placeholder="Workspace name..."
              autoFocus
              className="min-w-0 flex-1 rounded-md border border-[#32394A] bg-[#0C0E12] px-2.5 py-1 text-xs text-[#F1F4F9] placeholder-[#667085] focus:border-[#D95D39] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-[#D95D39] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#E56C48] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Add
            </button>
          </form>
        )}

        {/* Isolated CookieJar Context Metadata */}
        <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#667085]">
          <span className="tabular-nums">
            CookieJar · {activeWorkspace.cookies.length}{' '}
            {activeWorkspace.cookies.length === 1 ? 'cookie' : 'cookies'}
          </span>
          <button
            type="button"
            onClick={onInspectCookies}
            className="text-[#98A2B3] hover:text-[#D95D39] transition-colors cursor-pointer"
          >
            Inspect
          </button>
        </div>
      </div>

      {/* Vertical Tabs List */}
      <div className="flex-1 overflow-y-auto p-2.5">
        <div className="mb-2 flex items-center justify-between px-1.5 text-xs text-[#98A2B3]">
          <span>Vertical Tabs</span>
          <span className="font-mono text-[11px] text-[#667085] tabular-nums">
            {activeWorkspace.tabs.length}
          </span>
        </div>

        <div className="space-y-1">
          {rootTabs.map((tab) => {
            const children = childrenByParent.get(tab.id) ?? [];
            const hasChildren = children.length > 0;
            const meta = getTabShieldMeta(tab);
            const isPrimary = tab.id === activeWorkspace.activeTabId;
            const isSplit = tab.id === activeWorkspace.splitTabId;

            return (
              <div key={tab.id}>
                <div
                  className={`group flex items-center gap-1.5 rounded-md px-2 py-2 transition-colors ${
                    isPrimary
                      ? 'bg-[#1A1E28] text-[#F1F4F9] ring-1 ring-inset ring-[#32394A]'
                      : isSplit
                        ? 'bg-[#1A1E28]/60 text-[#D0D6E0] ring-1 ring-inset ring-[#252A36]'
                        : 'text-[#98A2B3] hover:bg-[#1A1E28]/60 hover:text-[#F1F4F9]'
                  }`}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={() => onToggleTabCollapse(tab.id)}
                      aria-label={tab.collapsed ? 'Expand child tabs' : 'Collapse child tabs'}
                      className="p-0.5 text-[#667085] hover:text-[#F1F4F9] cursor-pointer"
                    >
                      {tab.collapsed ? (
                        <ChevronRight className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : (
                    <span className="w-4 shrink-0 flex items-center justify-center">
                      {meta.active ? (
                        <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 text-[#D97706]" />
                      )}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectTab(tab.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="truncate text-xs font-medium leading-tight">
                      {tab.title}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#667085]">
                      <span className="truncate font-mono">{meta.domain}</span>
                      {meta.blockedCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#98A2B3] tabular-nums shrink-0">
                            {meta.blockedCount}
                          </span>
                        </>
                      )}
                      {isSplit && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#D95D39] shrink-0">Split</span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => onCreateTab(tab.id)}
                      title="Open Child Tab"
                      aria-label="Open Child Tab"
                      className="rounded p-1 text-[#667085] hover:bg-[#252A36] hover:text-[#F1F4F9] cursor-pointer"
                    >
                      <CornerDownRight className="h-3 w-3" />
                    </button>
                    {activeWorkspace.tabs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onCloseTab(tab.id)}
                        title="Close Tab"
                        aria-label="Close Tab"
                        className="rounded p-1 text-[#667085] hover:bg-[#252A36] hover:text-[#F1F4F9] cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Child Tree Tabs */}
                {hasChildren && !tab.collapsed && (
                  <div className="mt-1 ml-4 space-y-1 border-l border-[#252A36] pl-2">
                    {children.map((child) => {
                      const childMeta = getTabShieldMeta(child);
                      const childPrimary = child.id === activeWorkspace.activeTabId;
                      const childSplit = child.id === activeWorkspace.splitTabId;
                      return (
                        <div
                          key={child.id}
                          className={`group flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors ${
                            childPrimary
                              ? 'bg-[#1A1E28] text-[#F1F4F9] ring-1 ring-inset ring-[#32394A]'
                              : childSplit
                                ? 'bg-[#1A1E28]/60 text-[#D0D6E0] ring-1 ring-inset ring-[#252A36]'
                                : 'text-[#98A2B3] hover:bg-[#1A1E28]/60 hover:text-[#F1F4F9]'
                          }`}
                        >
                          {childMeta.active ? (
                            <ShieldCheck className="h-3 w-3 shrink-0 text-[#16A34A]" />
                          ) : (
                            <ShieldAlert className="h-3 w-3 shrink-0 text-[#D97706]" />
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectTab(child.id)}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <p className="truncate text-xs font-medium">{child.title}</p>
                            <p className="truncate font-mono text-[10px] text-[#667085]">
                              {childMeta.domain}
                              {childSplit ? ' · Split' : ''}
                            </p>
                          </button>
                          {activeWorkspace.tabs.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onCloseTab(child.id)}
                              title="Close Child Tab"
                              aria-label="Close Child Tab"
                              className="rounded p-1 text-[#667085] opacity-0 group-hover:opacity-100 hover:bg-[#252A36] hover:text-[#F1F4F9] cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* New Tab Footer Button */}
      <div className="border-t border-[#252A36] p-2.5">
        <button
          type="button"
          onClick={() => onCreateTab()}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-[#252A36] bg-[#1A1E28] px-3 py-2 text-xs font-medium text-[#F1F4F9] hover:border-[#D95D39] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5 text-[#D95D39]" />
          <span>New Tab</span>
        </button>
      </div>
    </aside>
  );
};
