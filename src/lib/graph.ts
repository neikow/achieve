import { db } from "@/lib/db";

/**
 * Would adding an edge "nodeId requires prerequisiteId" create a cycle?
 * True if prerequisiteId can already (transitively) reach nodeId via its own
 * prerequisite chain — i.e. nodeId is an ancestor requirement of prerequisiteId.
 */
export async function wouldCreateCycle(
  userId: string,
  nodeId: string,
  prerequisiteId: string
): Promise<boolean> {
  if (nodeId === prerequisiteId) return true;

  const edges = await db.prerequisite.findMany({
    where: { node: { userId } },
    select: { nodeId: true, prerequisiteId: true },
  });

  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adjacency.get(edge.nodeId) ?? [];
    list.push(edge.prerequisiteId);
    adjacency.set(edge.nodeId, list);
  }

  const stack = [prerequisiteId];
  const visited = new Set<string>();
  while (stack.length) {
    const current = stack.pop()!;
    if (current === nodeId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const next of adjacency.get(current) ?? []) stack.push(next);
  }
  return false;
}

export async function areAllPrerequisitesComplete(nodeId: string): Promise<boolean> {
  const prereqs = await db.prerequisite.findMany({
    where: { nodeId },
    select: { prerequisite: { select: { completedAt: true } } },
  });
  return prereqs.every((p) => p.prerequisite.completedAt !== null);
}

/**
 * Recompute a tab's nested-node completion from its members: complete iff
 * every member is complete. No-op if the tab currently has zero members —
 * an empty tab's completion is left as-is rather than vacuously flipping.
 */
export async function recomputeTabCompletion(tabId: string): Promise<void> {
  const tab = await db.tab.findUnique({ where: { id: tabId }, select: { nestedNodeId: true } });
  if (!tab) return;

  const members = await db.node.findMany({ where: { memberOfTabId: tabId }, select: { completedAt: true } });
  if (members.length === 0) return;

  const allComplete = members.every((m) => m.completedAt !== null);
  await db.node.update({
    where: { id: tab.nestedNodeId },
    data: { completedAt: allComplete ? new Date() : null },
  });
}
