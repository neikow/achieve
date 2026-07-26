"use client";

import { useEffect, useRef, useState } from "react";
import Button from "./Button";
import TextField from "./TextField";

type Props = {
  x: number;
  y: number;
  title: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
};

const ESTIMATED_WIDTH = 240;

export default function TextPromptPopover({
  x,
  y,
  title,
  initialValue = "",
  placeholder,
  confirmLabel = "Confirm",
  onConfirm,
  onCancel,
}: Props) {
  const [value, setValue] = useState(initialValue);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onCancel();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [onCancel]);

  function submit() {
    const trimmed = value.trim();
    if (trimmed) onConfirm(trimmed);
  }

  const left = Math.min(x, window.innerWidth - ESTIMATED_WIDTH - 8);

  return (
    <div
      ref={ref}
      style={{ left, top: y }}
      className="animate-dropdown-in fixed z-50 w-60 rounded-md border border-border bg-surface-overlay p-3 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]"
    >
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint">{title}</p>
      <TextField
        autoFocus
        value={value}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
        wrapperClassName="mb-2"
      />
      <div className="flex justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={submit}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
