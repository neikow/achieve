"use client";

import { useEffect, useRef, useState } from "react";
import { X, Copy, Check, Trash2, CalendarPlus, CalendarX, ExternalLink, Ungroup } from "lucide-react";
import type { ApiNode, NodeStatus } from "@/app/tree/types";
import type { NodeFieldPatch } from "@/app/tree/commands";
import Button from "@/components/ui/Button";
import IconButton from "@/components/ui/IconButton";
import TextField from "@/components/ui/TextField";
import Combobox from "@/components/ui/Combobox";
import TagsInput from "@/components/ui/TagsInput";
import IconPicker from "@/components/ui/IconPicker";
import RichTextEditor from "@/components/ui/RichTextEditor";

type TabInfo = {
  memberCount: number;
  onOpenTab: () => void;
  onUngroup: () => void;
  onDelete: () => void;
};

type Props = {
  node: ApiNode;
  status: NodeStatus;
  existingCategories: string[];
  existingTags: string[];
  tabInfo?: TabInfo;
  onClose: () => void;
  onCommit: (id: string, patch: NodeFieldPatch) => void;
  onToggleComplete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
};

const COMMIT_DEBOUNCE_MS = 500;

export default function NodePanel({
  node,
  status,
  existingCategories,
  existingTags,
  tabInfo,
  onClose,
  onCommit,
  onToggleComplete,
  onDuplicate,
  onDelete,
}: Props) {
  const [title, setTitle] = useState(node.title);
  const [notes, setNotes] = useState(node.notes);
  const [category, setCategory] = useState(node.category);
  const [tags, setTags] = useState(node.tags);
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
  const pendingPatchRef = useRef<NodeFieldPatch | null>(null);

  useEffect(() => {
    if (skipNextCommit.current) {
      skipNextCommit.current = false;
      return;
    }
    const patch: NodeFieldPatch = {
      title,
      notes,
      category,
      tags,
      icon,
      dueDate: dueDate ? new Date(dueDate).toISOString() : null,
    };
    pendingPatchRef.current = patch;
    const timer = setTimeout(() => {
      onCommit(node.id, patch);
      pendingPatchRef.current = null;
    }, COMMIT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, notes, category, tags, icon, dueDate]);

  // Flushes an edit still sitting in the debounce window when the panel unmounts —
  // closing it or picking a different node (which remounts via key={node.id}) within
  // COMMIT_DEBOUNCE_MS of the last keystroke used to silently drop it. []-deps so this
  // only fires on true unmount, not on every keystroke's cleanup; onCommit/byId being
  // whatever they were at mount is fine here since nothing else mutates this node's
  // editable fields while its own panel is open (no concurrent-editing in this app).
  useEffect(() => {
    return () => {
      if (pendingPatchRef.current) onCommit(node.id, pendingPatchRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="animate-panel-slide-in fixed right-0 top-0 h-full w-96 overflow-y-auto border-l border-border bg-surface p-5">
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

      <TextField
        label="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        wrapperClassName="mb-3"
        placeholder="Untitled"
        autoFocus={node.title === ""}
      />

      <div className="mb-3 flex gap-2">
        <IconPicker label="Icon" value={icon} onChange={setIcon} wrapperClassName="w-20" />
        <Combobox
          label="Category"
          value={category}
          onChange={setCategory}
          options={existingCategories}
          wrapperClassName="flex-1"
        />
      </div>

      <TagsInput label="Tags" value={tags} onChange={setTags} existingTags={existingTags} wrapperClassName="mb-3" />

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

      {tabInfo ? (
        <>
          <p className="mb-3 text-[0.8125rem] text-ink-muted">
            {tabInfo.memberCount} node{tabInfo.memberCount === 1 ? "" : "s"} inside
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={tabInfo.onOpenTab}>
              <ExternalLink size={14} />
              Open tab
            </Button>
            <Button variant="secondary" className="flex-1" onClick={tabInfo.onUngroup}>
              <Ungroup size={14} />
              Ungroup
            </Button>
          </div>
        </>
      ) : (
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => onDuplicate(node.id)}>
            <Copy size={14} />
            Duplicate
          </Button>
          <Button
            variant={node.completedAt ? "secondary" : "primary"}
            className={`flex-1 transition-transform duration-150 active:scale-95 ${
              node.completedAt
                ? "border-good-500/40 bg-good-500/10 text-good-400 hover:border-good-500/70 hover:bg-good-500/20 hover:text-good-400"
                : "bg-good-500 text-good-ink hover:scale-[1.02] hover:bg-good-400"
            }`}
            onClick={() => onToggleComplete(node.id)}
            disabled={status === "locked" && node.completedAt === null}
            title={status === "locked" && node.completedAt === null ? "Complete its prerequisites first" : undefined}
          >
            <Check size={14} />
            {node.completedAt ? "Mark incomplete" : "Mark complete"}
          </Button>
        </div>
      )}
      {tabInfo ? (
        <Button variant="danger" className="mt-2 w-full" onClick={tabInfo.onDelete}>
          <Trash2 size={14} />
          Delete tab
        </Button>
      ) : (
        <Button variant="danger" className="mt-2 w-full" onClick={() => onDelete(node.id)}>
          <Trash2 size={14} />
          Delete node
        </Button>
      )}
    </div>
  );
}
