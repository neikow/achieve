import { NODE_ICON_KEYS } from "./nodeIcons";

/**
 * Builds a prompt the user copies into an LLM of their choice, asking it to design a
 * learning path for `subject` in exactly the format `parseMarkdown` (./markdown.ts)
 * understands — the response can be pasted straight into the app's Import dialog.
 */
export function buildLearnPrompt(subject: string): string {
  return `Design a learning path for "${subject}" as a dependency graph of small, concrete steps — the kind that go on an achievement tracker, not a syllabus. Break it into 8-20 nodes, each one one sitting (an hour to a few days), ordered so prerequisites unlock what comes after.

Reply with ONLY a markdown document in exactly this format, nothing else — no commentary before or after:

# ${subject}

## <short, concrete step title>
- category: <one or two words grouping related steps, e.g. "Fundamentals">
- tags: <comma-separated freeform labels, e.g. "hands-on, reading" — omit this line if none>
- icon: <one of: ${NODE_ICON_KEYS.join(", ")}>
- status: todo
- requires: <comma-separated titles of steps that must be done first, omit this line if none>

<1-3 sentences of practical notes: what to actually do, a resource, or a tip>

## <next step title>
...

Rules:
- Every "## " line is one node; titles must be unique within the document.
- "requires" lists MUST reference other "## " titles from this same document, spelled exactly.
- Keep the graph shallow-ish and connected — a few parallel branches merging back is good, a single long chain is boring, a pile of disconnected islands is wrong.
- Use plain text notes, no markdown formatting inside them.`;
}
