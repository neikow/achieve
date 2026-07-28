"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";

type Props = {
  label?: string;
  value: string[];
  onChange: (tags: string[]) => void;
  existingTags: string[];
  wrapperClassName?: string;
};

export default function TagsInput({ label, value, onChange, existingTags, wrapperClassName = "" }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const selectedLower = useMemo(() => new Set(value.map((t) => t.toLowerCase())), [value]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return existingTags.filter((t) => !selectedLower.has(t.toLowerCase()) && (!q || t.toLowerCase().includes(q))).slice(0, 8);
  }, [existingTags, selectedLower, query]);

  function addTag(raw: string) {
    const tag = raw.trim();
    if (!tag || selectedLower.has(tag.toLowerCase())) {
      setQuery("");
      return;
    }
    onChange([...value, tag]);
    setQuery("");
  }

  function removeTag(tag: string) {
    onChange(value.filter((t) => t !== tag));
  }

  return (
    <div className={`relative ${wrapperClassName}`}>
      {label && (
        <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-ink-faint">{label}</label>
      )}
      <div
        className="flex min-h-[34px] w-full flex-wrap items-center gap-1 rounded-md border border-border bg-surface-raised px-2 py-1 transition-colors duration-150 focus-within:border-accent-500 focus-within:outline-none focus-within:ring-1 focus-within:ring-accent-500/40"
        onClick={(e) => e.currentTarget.querySelector("input")?.focus()}
      >
        {value.map((tag) => (
          <span
            key={tag}
            className="flex items-center gap-1 rounded-sm bg-surface-overlay px-1.5 py-0.5 text-[0.75rem] text-ink"
          >
            {tag}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeTag(tag);
              }}
              className="text-ink-faint transition-colors duration-100 hover:text-ink"
            >
              <X size={11} />
            </button>
          </span>
        ))}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              addTag(query);
            } else if (e.key === "Backspace" && query === "" && value.length > 0) {
              removeTag(value[value.length - 1]);
            }
          }}
          placeholder={value.length === 0 ? "Add tags…" : ""}
          className="min-w-[80px] flex-1 bg-transparent text-[0.8125rem] text-ink placeholder-ink-faint outline-none"
        />
      </div>
      {open && suggestions.length > 0 && (
        <div className="animate-dropdown-in absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-border bg-surface-overlay py-1 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]">
          {suggestions.map((tag) => (
            <button
              key={tag}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                addTag(tag);
              }}
              className="block w-full truncate px-3 py-1.5 text-left text-[0.8125rem] text-ink hover:bg-surface-raised"
            >
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
