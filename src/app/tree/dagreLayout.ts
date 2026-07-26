import dagre from "@dagrejs/dagre";
import type { ApiNode, ApiEdge } from "./types";

export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 72;

type Positioned = { node: ApiNode; x: number; y: number };

/**
 * Re-order nodes within each rank so same-category nodes sit adjacent, reusing the same
 * x-slots dagre computed. Ties within a category keep dagre's own x-order — dagre already
 * chose that order to minimize edge bends/crossings, so preserving it (instead of e.g.
 * sorting by title) keeps straight parent/child chains straight wherever clustering still
 * allows it.
 */
function clusterByCategory(positioned: Positioned[]): { id: string; x: number; y: number }[] {
  const byRank = new Map<number, Positioned[]>();
  for (const item of positioned) {
    const rankKey = Math.round(item.y);
    const list = byRank.get(rankKey) ?? [];
    list.push(item);
    byRank.set(rankKey, list);
  }

  const result: { id: string; x: number; y: number }[] = [];
  for (const items of byRank.values()) {
    const xSlots = items.map((i) => i.x).sort((a, b) => a - b);
    const sortedByCategory = [...items].sort((a, b) => {
      const categoryA = a.node.category || "￿";
      const categoryB = b.node.category || "￿";
      return categoryA.localeCompare(categoryB) || a.x - b.x;
    });
    sortedByCategory.forEach((item, i) => {
      result.push({ id: item.node.id, x: xSlots[i], y: item.y });
    });
  }
  return result;
}

export function computeLayout(nodes: ApiNode[], edges: ApiEdge[]): { id: string; x: number; y: number }[] {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: "TB", nodesep: 60, ranksep: 90 });

  for (const node of nodes) {
    graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of edges) {
    graph.setEdge(edge.prerequisiteId, edge.nodeId);
  }

  dagre.layout(graph);

  const positioned: Positioned[] = nodes.map((node) => {
    const pos = graph.node(node.id);
    return { node, x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 };
  });

  return clusterByCategory(positioned);
}
