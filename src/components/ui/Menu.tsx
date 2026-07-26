"use client";

import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";

export type MenuItem = {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  variant?: "default" | "danger";
  disabled?: boolean;
};

type Props = {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
};

const ESTIMATED_WIDTH = 200;
const ITEM_HEIGHT = 34;

export default function Menu({ x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const estimatedHeight = items.length * ITEM_HEIGHT + 8;
  const left = Math.min(x, window.innerWidth - ESTIMATED_WIDTH - 8);
  const top = Math.min(y, window.innerHeight - estimatedHeight - 8);

  return (
    <div
      ref={ref}
      style={{ left, top }}
      className="animate-dropdown-in fixed z-50 min-w-[200px] rounded-md border border-border bg-surface-overlay p-1 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]"
    >
      {items.map((item, i) => (
        <button
          key={i}
          disabled={item.disabled}
          onClick={() => {
            item.onClick();
            onClose();
          }}
          className={`flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-[0.8125rem] transition-colors duration-100 disabled:cursor-not-allowed disabled:text-ink-faint disabled:hover:bg-transparent ${
            item.variant === "danger" ? "text-danger-400 hover:bg-danger-500/10" : "text-ink hover:bg-surface-raised"
          }`}
        >
          {item.icon && <item.icon size={15} className="shrink-0" />}
          {item.label}
        </button>
      ))}
    </div>
  );
}
