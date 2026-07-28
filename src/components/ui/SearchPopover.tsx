"use client";

import { useEffect, useRef } from "react";
import { Search } from "lucide-react";
import { getNodeIcon } from "@/app/tree/nodeIcons";
import { categoryColor } from "@/app/tree/categoryColor";

export type SearchResult = { id: string; title: string; category: string; tags: string[]; icon: string };

type Props = {
  x: number;
  y: number;
  query: string;
  onQueryChange: (value: string) => void;
  results: SearchResult[];
  onSelect: (id: string) => void;
  onClose: () => void;
};

const ESTIMATED_WIDTH = 260;

export default function SearchPopover({ x, y, query, onQueryChange, results, onSelect, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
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

  const left = Math.min(x, window.innerWidth - ESTIMATED_WIDTH - 8);

  return (
    <div
      ref={ref}
      style={{ left, top: y }}
      className="animate-dropdown-in fixed z-50 w-64 rounded-md border border-border bg-surface-overlay p-2 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]"
    >
      <div className="mb-1 flex items-center gap-2 rounded-md border border-border bg-surface-raised px-2.5 py-1.5">
        <Search size={14} className="shrink-0 text-ink-faint" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) onSelect(results[0].id);
          }}
          placeholder="Search nodes…"
          className="w-full min-w-0 bg-transparent text-[0.8125rem] text-ink placeholder-ink-faint outline-none"
        />
      </div>
      {query.trim() && (
        <div className="max-h-64 overflow-y-auto">
          {results.length === 0 ? (
            <p className="px-2.5 py-2 text-[0.8125rem] text-ink-faint">No matches</p>
          ) : (
            results.map((r) => {
              const Icon = r.icon ? getNodeIcon(r.icon) : undefined;
              return (
                <button
                  key={r.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSelect(r.id)}
                  className="block w-full rounded-sm px-2.5 py-1.5 text-left transition-colors duration-100 hover:bg-surface-raised"
                >
                  <span className="flex items-center gap-2 text-[0.8125rem] text-ink">
                    {Icon && <Icon size={14} className="shrink-0 text-ink-muted" />}
                    <span className="min-w-0 flex-1 truncate">{r.title || "Untitled"}</span>
                    {r.category && (
                      <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] uppercase tracking-wide text-ink-faint">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: categoryColor(r.category) }}
                          aria-hidden
                        />
                        {r.category}
                      </span>
                    )}
                  </span>
                  {r.tags.length > 0 && (
                    <span className="mt-0.5 block truncate text-[10px] text-ink-faint">{r.tags.join(" · ")}</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
