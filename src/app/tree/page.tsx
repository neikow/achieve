"use client";

import { useEffect, useState } from "react";
import TabBar from "@/components/TabBar";
import TreeCanvas from "./TreeCanvas";
import type { ApiTab } from "./types";

export default function TreePage() {
  const [tabs, setTabs] = useState<ApiTab[]>([]);
  const [viewingTabId, setViewingTabId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  async function loadTabs() {
    const res = await fetch("/api/tabs");
    if (!res.ok) return;
    const data = await res.json();
    setTabs(data.tabs);
  }

  useEffect(() => {
    // Standard fetch-on-mount; loadTabs is also reused by rename/pin/ungroup as an explicit
    // refresh, so it can't be inlined into this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTabs();
  }, []);

  async function renameTab(id: string, name: string) {
    await fetch(`/api/tabs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    await loadTabs();
    setReloadToken((n) => n + 1);
  }

  async function togglePin(id: string) {
    const tab = tabs.find((t) => t.id === id);
    if (!tab) return;
    await fetch(`/api/tabs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: !tab.pinned }),
    });
    await loadTabs();
  }

  async function ungroupTab(id: string) {
    if (!confirm("Ungroup this tab? Its nodes return to the surrounding graph.")) return;
    const res = await fetch(`/api/tabs/${id}`, { method: "DELETE" });
    if (!res.ok) return;
    await loadTabs();
    if (viewingTabId === id) {
      setViewingTabId(null);
    } else {
      setReloadToken((n) => n + 1);
    }
  }

  return (
    <div className="flex h-screen w-screen flex-col bg-surface">
      <div className="z-10 border-b border-border bg-surface px-4 py-2">
        <TabBar
          tabs={tabs}
          activeTabId={viewingTabId}
          onSelectMain={() => setViewingTabId(null)}
          onSelectTab={(id) => setViewingTabId(id)}
          onTogglePin={togglePin}
          onRename={renameTab}
          onUngroup={ungroupTab}
        />
      </div>
      <div className="relative flex-1">
        <TreeCanvas
          key={viewingTabId ?? "main"}
          tabId={viewingTabId}
          tabs={tabs}
          reloadToken={reloadToken}
          onTabsChanged={loadTabs}
          onEnterTab={(id) => setViewingTabId(id)}
          onUngroupTab={ungroupTab}
        />
      </div>
    </div>
  );
}
