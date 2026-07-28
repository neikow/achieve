import type { ApiNode, ApiEdge } from "./types";
import { NODE_ICON_KEYS } from "./nodeIcons";
import { normalizeTags } from "@/lib/tags";

// Import/export format — one `##` heading per node, an optional metadata bullet list,
// then freeform notes until the next heading. `requires` links a node to other node
// titles *within the same document* (see parseMarkdown); nothing outside the pasted
// text can be referenced, so importing is always a self-contained, predictable batch.
const HEADING_RE = /^##\s+(.+)$/;
const TITLE_RE = /^#\s+(.+)$/;
const META_RE = /^-\s*([a-zA-Z]+)\s*:\s*(.*)$/;

function stripHtml(html: string): string {
  return html
    .replace(/<(p|div|br|li|h[1-6])[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function textToHtml(text: string): string {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return paragraphs.map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
}

/** Serializes a node set (plus the prerequisite edges between them) to the import format. */
export function exportToMarkdown(title: string, nodes: ApiNode[], edges: ApiEdge[]): string {
  const titleById = new Map(nodes.map((n) => [n.id, n.title || "Untitled"]));
  const lines: string[] = [`# ${title}`, ""];

  for (const node of nodes) {
    lines.push(`## ${node.title || "Untitled"}`, "");
    if (node.category) lines.push(`- category: ${node.category}`);
    if (node.tags.length > 0) lines.push(`- tags: ${node.tags.join(", ")}`);
    if (node.icon) lines.push(`- icon: ${node.icon}`);
    lines.push(`- status: ${node.completedAt ? "done" : "todo"}`);

    const requires = edges
      .filter((e) => e.nodeId === node.id)
      .map((e) => titleById.get(e.prerequisiteId))
      .filter((t): t is string => Boolean(t));
    if (requires.length > 0) lines.push(`- requires: ${requires.join(", ")}`);

    lines.push("");
    const notes = stripHtml(node.notes);
    if (notes) lines.push(notes, "");
  }

  return lines.join("\n").trim() + "\n";
}

export type ParsedGraph = { nodes: ApiNode[]; edges: ApiEdge[] };

/** Parses the format `exportToMarkdown` produces (and that a suitably-prompted LLM can produce). */
export function parseMarkdown(text: string): ParsedGraph {
  type Draft = {
    title: string;
    category: string;
    tags: string[];
    icon: string;
    completed: boolean;
    requires: string[];
    noteLines: string[];
  };

  const drafts: Draft[] = [];
  let current: Draft | null = null;

  for (const rawLine of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    const heading = line.match(HEADING_RE);
    if (heading) {
      current = {
        title: heading[1].trim(),
        category: "",
        tags: [],
        icon: "",
        completed: false,
        requires: [],
        noteLines: [],
      };
      drafts.push(current);
      continue;
    }
    if (!current || TITLE_RE.test(line)) continue;

    const meta = line.match(META_RE);
    if (meta) {
      const key = meta[1].toLowerCase();
      const value = meta[2].trim();
      if (key === "category") current.category = value;
      else if (key === "tags") current.tags = normalizeTags(value.split(","));
      else if (key === "icon") current.icon = NODE_ICON_KEYS.includes(value) ? value : "";
      else if (key === "status") current.completed = /^(done|complete|completed)$/i.test(value);
      else if (key === "requires") current.requires = value.split(",").map((s) => s.trim()).filter(Boolean);
      continue;
    }
    current.noteLines.push(rawLine);
  }

  const now = new Date().toISOString();
  const titleToId = new Map<string, string>();
  const nodes: ApiNode[] = drafts.map((d) => {
    const id = crypto.randomUUID();
    if (!titleToId.has(d.title.toLowerCase())) titleToId.set(d.title.toLowerCase(), id);
    return {
      id,
      userId: "",
      title: d.title,
      notes: textToHtml(d.noteLines.join("\n").trim()),
      category: d.category,
      tags: d.tags,
      dueDate: null,
      icon: d.icon,
      posX: 0,
      posY: 0,
      completedAt: d.completed ? now : null,
      createdAt: now,
      updatedAt: now,
    };
  });

  const edges: ApiEdge[] = [];
  drafts.forEach((draft, i) => {
    const nodeId = nodes[i].id;
    for (const req of draft.requires) {
      const prerequisiteId = titleToId.get(req.toLowerCase());
      if (prerequisiteId && prerequisiteId !== nodeId) {
        edges.push({ id: `${nodeId}:${prerequisiteId}`, nodeId, prerequisiteId });
      }
    }
  });

  return { nodes, edges };
}
