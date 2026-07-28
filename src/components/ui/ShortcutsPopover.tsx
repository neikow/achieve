"use client";

import { useEffect } from "react";

type Shortcut = { keys: string[]; label: string };
type StatusSwatch = { color: string; label: string };

const STATUS_LEGEND: StatusSwatch[] = [
  { color: "var(--color-border-strong)", label: "Locked — prerequisites incomplete" },
  { color: "var(--color-accent-500)", label: "Available — ready to work on" },
  { color: "var(--color-good-500)", label: "Completed" },
];

const SHORTCUTS: Shortcut[] = [
  { keys: ["Shift/Cmd", "+", "click", "or", "drag"], label: "Select multiple nodes" },
  { keys: ["Ctrl/Cmd", "G"], label: "Group selection into a tab" },
  { keys: ["Ctrl/Cmd", "Z"], label: "Undo" },
  { keys: ["Ctrl/Cmd", "Shift", "Z"], label: "Redo" },
  { keys: ["Ctrl/Cmd", "F"], label: "Search nodes" },
  { keys: ["Delete", "/", "Backspace"], label: "Delete selected node(s)" },
  { keys: ["Double-click", "canvas"], label: "Add a node here" },
  { keys: ["Double-click", "title"], label: "Rename a node" },
  { keys: ["Escape"], label: "Close the open menu/popover" },
  { keys: ["?"], label: "Show this cheat sheet" },
];

export default function ShortcutsPopover({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-dropdown-in w-full max-w-sm rounded-md border border-border bg-surface-overlay p-4 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]"
      >
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint">Node status</p>
        <div className="mb-4 flex flex-col gap-1.5">
          {STATUS_LEGEND.map((s) => (
            <div key={s.label} className="flex items-center gap-2 text-[0.8125rem] text-ink">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border-[1.5px]"
                style={{ borderColor: s.color }}
                aria-hidden
              />
              {s.label}
            </div>
          ))}
        </div>

        <p className="mb-3 text-[11px] font-medium uppercase tracking-wide text-ink-faint">Keyboard shortcuts</p>
        <div className="flex flex-col gap-2">
          {SHORTCUTS.map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-4">
              <span className="text-[0.8125rem] text-ink">{s.label}</span>
              <span className="flex shrink-0 items-center gap-1">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded-sm border border-border-strong bg-surface-raised px-1.5 py-0.5 font-mono text-[10px] text-ink-muted"
                  >
                    {k}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
