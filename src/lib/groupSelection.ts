export type GraphEdge = { nodeId: string; prerequisiteId: string };

/**
 * Whether a selection of node ids can be grouped into a tab.
 *
 * Builds an undirected adjacency graph using only edges where BOTH endpoints
 * are in the selection, then checks that induced subgraph is a single
 * connected component covering every selected id. This catches both a
 * disjoint selection (separate components) and a "gap" (an unselected node
 * sitting between two selected ones has no direct edge between them in the
 * induced graph, so they land in different components) with one check.
 */
export function isSelectionGroupable(selectedIds: string[], edges: GraphEdge[]): boolean {
  if (selectedIds.length < 2) return false;

  const selectedSet = new Set(selectedIds);
  const adjacency = new Map<string, Set<string>>();
  for (const id of selectedIds) adjacency.set(id, new Set());

  for (const edge of edges) {
    if (selectedSet.has(edge.nodeId) && selectedSet.has(edge.prerequisiteId)) {
      adjacency.get(edge.nodeId)!.add(edge.prerequisiteId);
      adjacency.get(edge.prerequisiteId)!.add(edge.nodeId);
    }
  }

  const visited = new Set<string>();
  const stack = [selectedIds[0]];
  while (stack.length) {
    const current = stack.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    // `current` always came from `selectedIds` (the seed, or a neighbor drawn from this same
    // map), so it's always a key here — every selected id is pre-populated on line 18.
    for (const neighbor of adjacency.get(current)!) stack.push(neighbor);
  }

  return visited.size === selectedIds.length;
}
