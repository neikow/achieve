const MAX_TAG_LENGTH = 40;
const MAX_TAGS = 20;

/** DB storage is a comma-separated string (SQLite has no array column) — this is the boundary. */
export function parseTags(csv: string): string[] {
  if (!csv) return [];
  return csv
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Trims, drops empties, de-dupes case-insensitively (first occurrence wins), and caps length/count. */
export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().slice(0, MAX_TAG_LENGTH);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length >= MAX_TAGS) break;
  }
  return result;
}

export function serializeTags(tags: string[]): string {
  return normalizeTags(tags).join(",");
}

/** Maps a DB row's csv `tags` string to the API-facing `tags: string[]` shape. */
export function withParsedTags<T extends { tags: string }>(node: T): Omit<T, "tags"> & { tags: string[] } {
  return { ...node, tags: parseTags(node.tags) };
}
