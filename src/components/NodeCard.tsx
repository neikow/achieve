"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Handle, Position } from "@xyflow/react";
import { Plus, Check, Clock } from "lucide-react";
import type { NodeStatus } from "@/app/tree/types";
import { categoryColor } from "@/app/tree/categoryColor";
import { getNodeIcon } from "@/app/tree/nodeIcons";
import IconButton from "@/components/ui/IconButton";

export type NodeCardData = {
  title: string;
  category: string;
  icon: string;
  status: NodeStatus;
  isTab?: boolean;
  ghost?: boolean;
  dimmed?: boolean;
  dueLabel?: string;
  dueUrgent?: "overdue" | "soon";
  onAddAbove?: () => void;
  onAddBelow?: () => void;
  onToggleComplete?: () => void;
  onRenameCommit?: (title: string) => void;
};

const DUE_BADGE_STYLES: Record<"overdue" | "soon", string> = {
  overdue: "text-danger-400",
  soon: "text-accent-400",
};

const STATUS_STYLES: Record<NodeStatus, string> = {
  locked: "border-border bg-surface text-ink-faint",
  available: "border-accent-500 bg-surface-raised text-ink",
  completed: "border-good-500 bg-surface-raised text-ink",
};

// Faintly visible at rest (not opacity-0) so the app's core linking affordance is
// discoverable without requiring a hover to even know it exists.
const GHOST_BUTTON_CLASSES =
  "nodrag absolute left-[calc(50%+22px)] z-10 border border-border bg-surface-overlay text-ink-muted opacity-35 transition-[opacity,background-color,color] duration-150 hover:border-accent-500 hover:bg-accent-500 hover:text-accent-ink hover:opacity-100 group-hover:opacity-100";

type NodeCardProps = {
  data: NodeCardData;
  selected?: boolean;
};

export default function NodeCard({ data, selected }: NodeCardProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [rippling, setRippling] = useState(false);
  const wasCompleted = useRef(data.status === "completed");
  const editableRef = useRef<HTMLDivElement>(null);
  const completed = data.status === "completed";
  const locked = data.status === "locked";
  const SelectedIcon = useMemo(() => (data.icon ? getNodeIcon(data.icon) : undefined), [data.icon]);

  useEffect(() => {
    if (completed && !wasCompleted.current) {
      setRippling(true);
      const timer = setTimeout(() => setRippling(false), 650);
      wasCompleted.current = completed;
      return () => clearTimeout(timer);
    }
    wasCompleted.current = completed;
  }, [completed]);

  useEffect(() => {
    if (!editingTitle || !editableRef.current) return;
    const el = editableRef.current;
    el.textContent = data.title;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTitle]);

  function commitRename() {
    setEditingTitle(false);
    const trimmed = (editableRef.current?.textContent ?? "").trim();
    if (trimmed && trimmed !== data.title) data.onRenameCommit?.(trimmed);
  }

  return (
    <div
      className={`group relative animate-node-enter transition-opacity duration-150 ${data.ghost ? "cursor-default" : ""} ${data.dimmed ? "opacity-25" : ""}`}
    >
      {data.onAddAbove && (
        <IconButton
          label="Add prerequisite above"
          onClick={(e) => {
            e.stopPropagation();
            data.onAddAbove?.();
          }}
          className={`-top-3 ${GHOST_BUTTON_CLASSES}`}
        >
          <Plus size={13} />
        </IconButton>
      )}

      {data.isTab && (
        <>
          <div
            className={`absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-md border-[1.5px] ${STATUS_STYLES[data.status]}`}
            aria-hidden
          />
          <div
            className={`absolute inset-0 translate-x-0.75 translate-y-0.75 rounded-md border-[1.5px] ${STATUS_STYLES[data.status]}`}
            aria-hidden
          />
        </>
      )}

      <div
        className={`relative w-fit min-w-[96px] max-w-[224px] rounded-md border-[1.5px] px-3 py-2 text-[0.8125rem] transition-colors duration-150 ${
          data.ghost ? "border-dashed border-border bg-transparent text-ink-faint opacity-50" : STATUS_STYLES[data.status]
        } ${selected ? "ring-2 ring-accent-400 ring-offset-2 ring-offset-surface" : ""}`}
      >
        {rippling && (
          <span
            aria-hidden
            className="animate-node-complete-ripple pointer-events-none absolute inset-0 rounded-md border-2 border-good-500"
          />
        )}

        <Handle type="target" position={Position.Top} className="!border-border-strong !bg-surface-overlay" />

        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line react-hooks/static-components -- SelectedIcon is one of a
              fixed set of stateless lucide icon components looked up by key; swapping which one
              renders when data.icon changes has no state to lose. */}
          {SelectedIcon && <SelectedIcon size={15} className="shrink-0" />}

          {editingTitle ? (
            <div
              ref={editableRef}
              contentEditable
              suppressContentEditableWarning
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitRename();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingTitle(false);
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className="nodrag min-w-0 flex-1 whitespace-normal break-words border-b border-accent-500 bg-transparent font-medium text-ink outline-none"
            />
          ) : (
            <span
              className="min-w-0 flex-1 whitespace-normal break-words font-medium"
              onDoubleClick={
                data.onRenameCommit
                  ? (e) => {
                      e.stopPropagation();
                      setEditingTitle(true);
                    }
                  : undefined
              }
            >
              {data.title}
            </span>
          )}

          {data.onToggleComplete && (
            <IconButton
              label={locked && !completed ? "Complete its prerequisites first" : completed ? "Mark incomplete" : "Mark complete"}
              disabled={locked && !completed}
              onClick={(e) => {
                e.stopPropagation();
                data.onToggleComplete?.();
              }}
              className={`nodrag ml-auto shrink-0 border ${
                completed
                  ? "border-good-500 bg-good-500 text-good-ink"
                  : "border-border-strong bg-transparent text-transparent hover:border-accent-500 hover:text-accent-500"
              }`}
            >
              <Check size={12} strokeWidth={3} />
            </IconButton>
          )}
        </div>

        {data.category && (
          <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-ink-muted">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: categoryColor(data.category) }}
              aria-hidden
            />
            <span className="truncate uppercase tracking-wide">{data.category}</span>
          </div>
        )}

        {data.dueLabel && data.dueUrgent && (
          <div className={`mt-1.5 flex items-center gap-1 text-[11px] font-medium ${DUE_BADGE_STYLES[data.dueUrgent]}`}>
            <Clock size={11} className="shrink-0" />
            {data.dueLabel}
          </div>
        )}

        <Handle type="source" position={Position.Bottom} className="!border-border-strong !bg-surface-overlay" />
      </div>

      {data.onAddBelow && (
        <IconButton
          label="Add dependent below"
          onClick={(e) => {
            e.stopPropagation();
            data.onAddBelow?.();
          }}
          className={`-bottom-3 ${GHOST_BUTTON_CLASSES}`}
        >
          <Plus size={13} />
        </IconButton>
      )}
    </div>
  );
}
