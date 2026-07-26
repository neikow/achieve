"use client";

import { useState } from "react";
import { Pin, PinOff, ChevronDown, Layers } from "lucide-react";
import type { ApiTab } from "@/app/tree/types";
import Menu, { type MenuItem } from "@/components/ui/Menu";
import TextPromptPopover from "@/components/ui/TextPromptPopover";

type Props = {
  tabs: ApiTab[];
  activeTabId: string | null;
  onSelectMain: () => void;
  onSelectTab: (id: string) => void;
  onTogglePin: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onUngroup: (id: string) => void;
};

type TabMenuState = { x: number; y: number; tab: ApiTab } | null;
type RenameState = { x: number; y: number; tab: ApiTab } | null;

export default function TabBar({
  tabs,
  activeTabId,
  onSelectMain,
  onSelectTab,
  onTogglePin,
  onRename,
  onUngroup,
}: Props) {
  const [tabMenu, setTabMenu] = useState<TabMenuState>(null);
  const [renamePrompt, setRenamePrompt] = useState<RenameState>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);

  const pinned = tabs.filter((t) => t.pinned);
  const unpinned = tabs.filter((t) => !t.pinned);

  function openTabMenu(e: React.MouseEvent, tab: ApiTab) {
    e.preventDefault();
    setTabMenu({ x: e.clientX, y: e.clientY, tab });
  }

  const tabMenuItems: MenuItem[] = tabMenu
    ? [
        {
          label: tabMenu.tab.pinned ? "Unpin" : "Pin",
          icon: tabMenu.tab.pinned ? PinOff : Pin,
          onClick: () => onTogglePin(tabMenu.tab.id),
        },
        {
          label: "Rename",
          onClick: () => setRenamePrompt({ x: tabMenu.x, y: tabMenu.y, tab: tabMenu.tab }),
        },
        {
          label: "Ungroup",
          variant: "danger",
          onClick: () => onUngroup(tabMenu.tab.id),
        },
      ]
    : [];

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onSelectMain}
        className={`rounded-md px-3 py-1.5 text-[0.8125rem] font-medium transition-colors duration-150 ${
          activeTabId === null
            ? "bg-accent-500 text-accent-ink"
            : "text-ink-muted hover:bg-surface-overlay hover:text-ink"
        }`}
      >
        Main
      </button>

      {pinned.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onSelectTab(tab.id)}
          onContextMenu={(e) => openTabMenu(e, tab)}
          className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-[0.8125rem] font-medium transition-colors duration-150 ${
            activeTabId === tab.id
              ? "bg-accent-500 text-accent-ink"
              : "text-ink-muted hover:bg-surface-overlay hover:text-ink"
          }`}
        >
          <Pin size={11} />
          <span className="max-w-[140px] truncate">{tab.name}</span>
        </button>
      ))}

      {unpinned.length > 0 && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setOverflowOpen((o) => !o)}
            onBlur={() => setOverflowOpen(false)}
            className="flex items-center gap-1 rounded-md px-2 py-1.5 text-[0.8125rem] text-ink-muted transition-colors duration-150 hover:bg-surface-overlay hover:text-ink"
          >
            <Layers size={13} />
            {unpinned.length}
            <ChevronDown size={12} />
          </button>
          {overflowOpen && (
            <div className="animate-dropdown-in absolute left-0 z-20 mt-1 min-w-[180px] rounded-md border border-border bg-surface-overlay p-1 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]">
              {unpinned.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSelectTab(tab.id);
                    setOverflowOpen(false);
                  }}
                  onContextMenu={(e) => openTabMenu(e, tab)}
                  className={`block w-full truncate rounded-sm px-2.5 py-1.5 text-left text-[0.8125rem] transition-colors duration-100 ${
                    activeTabId === tab.id ? "text-accent-400" : "text-ink hover:bg-surface-raised"
                  }`}
                >
                  {tab.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tabMenu && <Menu x={tabMenu.x} y={tabMenu.y} items={tabMenuItems} onClose={() => setTabMenu(null)} />}

      {renamePrompt && (
        <TextPromptPopover
          x={renamePrompt.x}
          y={renamePrompt.y}
          title="Rename tab"
          initialValue={renamePrompt.tab.name}
          confirmLabel="Rename"
          onConfirm={(value) => {
            onRename(renamePrompt.tab.id, value);
            setRenamePrompt(null);
          }}
          onCancel={() => setRenamePrompt(null)}
        />
      )}
    </div>
  );
}
