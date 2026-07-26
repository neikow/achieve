"use client";

import { useEffect, useRef, useState } from "react";
import { X, Copy, Check, Trash2, CalendarPlus, CalendarX } from "lucide-react";
import type { ApiNode, NodeStatus } from "@/app/tree/types";
import type { NodeFieldPatch } from "@/app/tree/commands";
import Button from "@/components/ui/Button";
import IconButton from "@/components/ui/IconButton";
import TextField from "@/components/ui/TextField";
import Combobox from "@/components/ui/Combobox";
import RichTextEditor from "@/components/ui/RichTextEditor";

type Props = {
  node: ApiNode;
  status: NodeStatus;
  existingCategories: string[];
  onClose: () => void;
  onCommit: (id: string, patch: NodeFieldPatch) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
};

const COMMIT_DEBOUNCE_MS = 500;

export default function NodePanel({
  node,
  status,
  existingCategories,
  onClose,
  onCommit,
  onDuplicate,
  onDelete,
}: Props) {
  const [title, setTitle] = useState(node.title);
  const [notes, setNotes] = useState(node.notes);
  const [category, setCategory] = useState(node.category);
  const [points, setPoints] = useState(node.points);
  const [icon, setIcon] = useState(node.icon);
  const [dueDate, setDueDate] = useState(node.dueDate ? node.dueDate.slice(0, 10) : "");
  const [dueDateEnabled, setDueDateEnabled] = useState(node.dueDate !== null);

  function toggleDueDate() {
    const next = !dueDateEnabled;
    setDueDateEnabled(next);
    if (!next) setDueDate("");
  }

  // Parent renders NodePanel with key={node.id}, so switching the selected node remounts
  // this component fresh — no effect needed to reset fields when `node` changes.
  const skipNextCommit = useRef(true);

  useEffect(() => {
    if (skipNextCommit.current) {
      skipNextCommit.current = false;
      return;
    }
    const timer = setTimeout(() => {
      onCommit(node.id, {
        title,
        notes,
        category,
        points,
        icon,
        dueDate: dueDate ? new Date(dueDate).toISOString() : null,
      });
    }, COMMIT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, notes, category, points, icon, dueDate]);

  function toggleComplete() {
    onCommit(node.id, { completed: node.completedAt === null });
  }

  return (
    <div className="fixed right-0 top-0 h-full w-96 overflow-y-auto border-l border-border bg-surface p-5">
      <div className="mb-5 flex items-center justify-between">
        <span
          className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide ${
            status === "completed"
              ? "bg-good-ink text-good-400"
              : status === "available"
                ? "bg-accent-ink text-accent-400"
                : "bg-surface-raised text-ink-faint"
          }`}
        >
          {status}
        </span>
        <IconButton
          label="Close panel"
          onClick={onClose}
          className="bg-transparent text-ink-faint hover:bg-surface-raised hover:text-ink"
        >
          <X size={14} />
        </IconButton>
      </div>

      <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} wrapperClassName="mb-3" />

      <div className="mb-3 flex gap-2">
        <TextField
          label="Icon"
          value={icon}
          onChange={(e) => setIcon(e.target.value)}
          placeholder="🎯"
          wrapperClassName="flex-1"
        />
        <Combobox
          label="Category"
          value={category}
          onChange={setCategory}
          options={existingCategories}
          wrapperClassName="flex-1"
        />
        <TextField
          label="Points"
          type="number"
          min={0}
          value={points}
          onChange={(e) => setPoints(Number(e.target.value))}
          wrapperClassName="w-20"
        />
      </div>

      <div className="mb-4">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">Due date</span>
          <button
            type="button"
            onClick={toggleDueDate}
            className="flex items-center gap-1 text-[11px] text-ink-muted transition-colors duration-100 hover:text-ink"
          >
            {dueDateEnabled ? (
              <>
                <CalendarX size={12} />
                Remove
              </>
            ) : (
              <>
                <CalendarPlus size={12} />
                Add due date
              </>
            )}
          </button>
        </div>
        {dueDateEnabled && (
          <TextField type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} autoFocus />
        )}
      </div>

      <RichTextEditor label="Notes / journal" content={notes} onChange={setNotes} wrapperClassName="mb-4" />

      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => onDuplicate(node.id)}>
          <Copy size={14} />
          Duplicate
        </Button>
        <Button
          variant="primary"
          className="flex-1"
          onClick={toggleComplete}
          disabled={status === "locked" && node.completedAt === null}
        >
          <Check size={14} />
          {node.completedAt ? "Mark incomplete" : "Mark complete"}
        </Button>
      </div>
      <Button variant="danger" className="mt-2 w-full" onClick={() => onDelete(node.id)}>
        <Trash2 size={14} />
        Delete node
      </Button>
    </div>
  );
}
