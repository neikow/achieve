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
