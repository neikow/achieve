"use client";

import { useEffect, useRef, useState } from "react";
import Button from "./Button";
import Combobox from "./Combobox";
import TagsInput from "./TagsInput";

type Props = {
  x: number;
  bottom: number;
  count: number;
  existingCategories: string[];
  existingTags: string[];
  onApply: (patch: { category?: string; addTags: string[] }) => void;
  onCancel: () => void;
};

const ESTIMATED_WIDTH = 260;

export default function BulkEditPopover({ x, bottom, count, existingCategories, existingTags, onApply, onCancel }: Props) {
  const [category, setCategory] = useState("");
  const [addTags, setAddTags] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onCancel();
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onCancel]);

  function submit() {
    const trimmedCategory = category.trim();
    if (!trimmedCategory && addTags.length === 0) {
      onCancel();
      return;
    }
    onApply({ category: trimmedCategory || undefined, addTags });
  }

  const left = Math.min(x, window.innerWidth - ESTIMATED_WIDTH - 8);

  return (
    <div
      ref={ref}
      style={{ left, bottom }}
      className="animate-dropdown-in fixed z-50 w-64 rounded-md border border-border bg-surface-overlay p-3 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]"
    >
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint">
        Edit {count} node{count === 1 ? "" : "s"}
      </p>
      <Combobox
        label="Set category"
        value={category}
        onChange={setCategory}
        options={existingCategories}
        placeholder="Leave unchanged"
      />
      <TagsInput
        label="Add tags"
        value={addTags}
        onChange={setAddTags}
        existingTags={existingTags}
        wrapperClassName="mt-2"
      />
      <p className="mt-2 text-[11px] text-ink-faint">Category is set on every selected node; tags are added, not replaced.</p>
      <div className="mt-3 flex justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={submit}>
          Apply
        </Button>
      </div>
    </div>
  );
}
