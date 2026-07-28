"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Settings, LogOut } from "lucide-react";
import TabBar from "@/components/TabBar";
import IconButton from "@/components/ui/IconButton";
import Menu from "@/components/ui/Menu";
import Toast from "@/components/ui/Toast";
import TreeCanvas from "./TreeCanvas";
import { useToast } from "./useToast";
import { useConfirm } from "./useConfirm";
import type { ApiTab } from "./types";

export default function TreePage() {
  const router = useRouter();
  const [tabs, setTabs] = useState<ApiTab[]>([]);
  const [viewingTabId, setViewingTabId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [settingsMenuPos, setSettingsMenuPos] = useState<{ x: number; y: number } | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const { errorMsg, infoMsg, showError, showInfo } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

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
    const res = await fetch(`/api/tabs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(`Rename tab: ${data.error ?? "could not save"}`);
      return;
    }
    await loadTabs();
    setReloadToken((n) => n + 1);
  }

  async function togglePin(id: string) {
    const tab = tabs.find((t) => t.id === id);
    if (!tab) return;
    const res = await fetch(`/api/tabs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: !tab.pinned }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(`${tab.pinned ? "Unpin" : "Pin"} tab: ${data.error ?? "could not save"}`);
      return;
    }
    await loadTabs();
  }

  async function createTab(name: string) {
    const res = await fetch("/api/tabs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, nodeIds: [] }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(`New tab: ${data.error ?? "could not create"}`);
      return;
    }
    const { tab } = await res.json();
    await loadTabs();
    setViewingTabId(tab.id);
  }

  async function ungroupTab(id: string) {
    const ok = await confirm("Ungroup this tab?", "Its nodes return to the surrounding graph.", {
      confirmLabel: "Ungroup",
    });
    if (!ok) return;
    const res = await fetch(`/api/tabs/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(`Ungroup tab: ${data.error ?? "could not ungroup"}`);
      return;
    }
    await loadTabs();
    if (viewingTabId === id) {
      setViewingTabId(null);
    } else {
      setReloadToken((n) => n + 1);
    }
  }

  async function deleteTab(id: string) {
    const tab = tabs.find((t) => t.id === id);
    const count = tab?.memberCount ?? 0;
    const message =
      count > 0
        ? `Permanently delete "${tab?.name}" and the ${count} node${count === 1 ? "" : "s"} inside it? This cannot be undone.`
        : `Permanently delete "${tab?.name}"? This cannot be undone.`;
    const ok = await confirm("Delete this tab?", message, { danger: true, confirmLabel: "Delete" });
    if (!ok) return;
    const res = await fetch(`/api/tabs/${id}?mode=delete`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(`Delete tab: ${data.error ?? "could not delete"}`);
      return;
    }
    await loadTabs();
    if (viewingTabId === id) {
      setViewingTabId(null);
    } else {
      setReloadToken((n) => n + 1);
    }
  }

  return (
    <div className="flex h-screen w-screen flex-col bg-surface">
      <div className="z-20 flex items-center justify-between border-b border-border bg-surface px-4 py-2">
        <TabBar
          tabs={tabs}
          activeTabId={viewingTabId}
          onSelectMain={() => setViewingTabId(null)}
          onSelectTab={(id) => setViewingTabId(id)}
          onTogglePin={togglePin}
          onRename={renameTab}
          onUngroup={ungroupTab}
          onDelete={deleteTab}
          onCreateTab={createTab}
        />

        <IconButton
          ref={settingsButtonRef}
          label="Settings"
          onClick={() => {
            const rect = settingsButtonRef.current?.getBoundingClientRect();
            if (rect) setSettingsMenuPos({ x: rect.right, y: rect.bottom + 6 });
          }}
          className="h-8 w-8 border border-border bg-surface-raised text-ink-muted hover:bg-surface-overlay hover:text-ink"
        >
          <Settings size={15} />
        </IconButton>

        {settingsMenuPos && (
          <Menu
            x={settingsMenuPos.x}
            y={settingsMenuPos.y}
            onClose={() => setSettingsMenuPos(null)}
            items={[{ label: "Log out", icon: LogOut, onClick: logout }]}
          />
        )}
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
          onDeleteTab={deleteTab}
          onExitTab={() => setViewingTabId(null)}
          showError={showError}
          showInfo={showInfo}
          confirm={confirm}
        />
      </div>
      <Toast error={errorMsg} info={infoMsg} />
      {confirmDialog}
    </div>
  );
}
