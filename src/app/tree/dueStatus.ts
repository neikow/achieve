export type DueUrgency = "overdue" | "soon" | "later" | "none";

const SOON_DAYS = 3;
const MS_PER_DAY = 86_400_000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function daysUntil(dueDate: string, now: Date): number {
  return Math.round((startOfDay(new Date(dueDate)).getTime() - startOfDay(now).getTime()) / MS_PER_DAY);
}

/**
 * Day-granularity urgency for a due date — a completed node is never urgent regardless
 * of its date, and "today" isn't overdue until tomorrow.
 */
export function computeDueUrgency(dueDate: string | null, completedAt: string | null, now = new Date()): DueUrgency {
  if (!dueDate || completedAt) return "none";
  const days = daysUntil(dueDate, now);
  if (days < 0) return "overdue";
  if (days <= SOON_DAYS) return "soon";
  return "later";
}

/** Short, human label for a due date — only meaningful to show for overdue/soon urgency. */
export function formatDueLabel(dueDate: string, now = new Date()): string {
  const days = daysUntil(dueDate, now);
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days === -1) return "Overdue 1d";
  if (days < 0) return `Overdue ${-days}d`;
  return `Due in ${days}d`;
}
