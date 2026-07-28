"use client";

import { useEffect, useRef, useState } from "react";
import Button from "./Button";

type Props = {
  onConfirm: (value: string) => void;
  onCancel: () => void;
};

export default function ImportPopover({ onConfirm, onCancel }: Props) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  function submit() {
    const trimmed = value.trim();
    if (trimmed) onConfirm(trimmed);
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-dropdown-in w-full max-w-lg rounded-md border border-border bg-surface-overlay p-4 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]"
      >
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint">Import from markdown</p>
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={"# Learning path\n\n## First step\n- category: Setup\n- status: todo\n"}
          rows={14}
          className="w-full resize-none rounded-md border border-border bg-surface-raised px-3 py-2 font-mono text-xs text-ink placeholder-ink-faint transition-colors duration-150 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500/40"
        />
        <p className="mt-2 text-[11px] text-ink-faint">
          Creates new nodes from this document, wired to each other only, then re-arranges the view.
        </p>
        <div className="mt-3 flex justify-end gap-1.5">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={submit} disabled={!value.trim()}>
            Import
          </Button>
        </div>
      </div>
    </div>
  );
}
