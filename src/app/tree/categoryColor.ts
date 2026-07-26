/** Deterministic color per category name, so the same category always renders the same dot color. */
export function categoryColor(category: string): string {
  const trimmed = category.trim();
  if (!trimmed) return "oklch(48% 0.01 75)";
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  }
  const hue = hash % 360;
  return `oklch(70% 0.11 ${hue})`;
}
