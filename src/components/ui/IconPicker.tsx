"use client";

import { useMemo, useState } from "react";
import { NODE_ICONS, getNodeIcon } from "@/app/tree/nodeIcons";

type Props = {
  label?: string;
  value: string;
  onChange: (key: string) => void;
  wrapperClassName?: string;
};

export default function IconPicker({ label, value, onChange, wrapperClassName = "" }: Props) {
  const [open, setOpen] = useState(false);
  const SelectedIcon = useMemo(() => (value ? getNodeIcon(value) : undefined), [value]);

  return (
    <div className={`relative ${wrapperClassName}`}>
      {label && (
        <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-ink-faint">{label}</label>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
        className="flex h-[34px] w-full items-center justify-center rounded-md border border-border bg-surface-raised text-ink transition-colors duration-150 hover:border-border-strong focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500/40"
      >
        {/* eslint-disable-next-line react-hooks/static-components -- SelectedIcon is one of a
            fixed set of stateless lucide icon components looked up by key; swapping which one
            renders when value changes has no state to lose. */}
        {SelectedIcon ? <SelectedIcon size={16} /> : <span className="text-xs text-ink-faint">None</span>}
      </button>
      {open && (
        <div className="animate-dropdown-in absolute z-20 mt-1 grid w-56 grid-cols-6 gap-1 rounded-md border border-border bg-surface-overlay p-2 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
            className={`col-span-2 flex h-8 items-center justify-center rounded text-[10px] uppercase tracking-wide transition-colors duration-100 ${
              !value ? "bg-accent-500 text-accent-ink" : "text-ink-faint hover:bg-surface-raised hover:text-ink"
            }`}
          >
            None
          </button>
          {NODE_ICONS.map(({ key, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(key);
                setOpen(false);
              }}
              className={`flex h-8 items-center justify-center rounded transition-colors duration-100 ${
                value === key ? "bg-accent-500 text-accent-ink" : "text-ink-muted hover:bg-surface-raised hover:text-ink"
              }`}
            >
              <Icon size={15} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
