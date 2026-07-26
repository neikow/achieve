"use client";

import { useMemo, useState } from "react";
import TextField from "./TextField";

type Props = {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  wrapperClassName?: string;
};

export default function Combobox({ label, value, onChange, options, placeholder, wrapperClassName = "" }: Props) {
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    const query = value.trim().toLowerCase();
    const matches = query ? options.filter((o) => o.toLowerCase().includes(query)) : options;
    return matches.slice(0, 8);
  }, [options, value]);

  const hasExactMatch = options.some((o) => o.toLowerCase() === value.trim().toLowerCase());

  return (
    <div className={`relative ${wrapperClassName}`}>
      <TextField
        label={label}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        autoComplete="off"
      />
      {open && (filtered.length > 0 || (value.trim() && !hasExactMatch)) && (
        <div className="animate-dropdown-in absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-border bg-surface-overlay py-1 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]">
          {filtered.map((option) => (
            <button
              key={option}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(option);
                setOpen(false);
              }}
              className="block w-full truncate px-3 py-1.5 text-left text-[0.8125rem] text-ink hover:bg-surface-raised"
            >
              {option}
            </button>
          ))}
          {value.trim() && !hasExactMatch && (
            <div className="border-t border-border px-3 py-1.5 text-[0.75rem] text-ink-faint">
              Press Enter to use “{value.trim()}”
            </div>
          )}
        </div>
      )}
    </div>
  );
}
