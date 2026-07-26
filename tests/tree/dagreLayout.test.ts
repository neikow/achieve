import { describe, it, expect } from "vitest";
import { computeLayout } from "@/app/tree/dagreLayout";
import type { ApiNode, ApiEdge } from "@/app/tree/types";

function makeNode(id: string, category = ""): ApiNode {
  return {
    id,
    userId: "u1",
    title: id,
    notes: "",
    category,
    points: 0,
    dueDate: null,
    icon: "",
    posX: 0,
    posY: 0,
    completedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("computeLayout", () => {
  it("returns a position for every node", () => {
    const nodes = [makeNode("a"), makeNode("b"), makeNode("c")];
    const edges: ApiEdge[] = [{ id: "e1", nodeId: "b", prerequisiteId: "a" }];
    const positions = computeLayout(nodes, edges);
    expect(positions.map((p) => p.id).sort()).toEqual(["a", "b", "c"]);
    for (const p of positions) {
      expect(typeof p.x).toBe("number");
      expect(typeof p.y).toBe("number");
    }
  });

  it("places a prerequisite above the node that depends on it (top-down rank)", () => {
    const nodes = [makeNode("prereq"), makeNode("dependent")];
    const edges: ApiEdge[] = [{ id: "e1", nodeId: "dependent", prerequisiteId: "prereq" }];
    const positions = computeLayout(nodes, edges);
    const prereqPos = positions.find((p) => p.id === "prereq")!;
    const dependentPos = positions.find((p) => p.id === "dependent")!;
    expect(prereqPos.y).toBeLessThan(dependentPos.y);
  });

  it("handles a graph with no edges", () => {
    const nodes = [makeNode("solo1"), makeNode("solo2")];
    const positions = computeLayout(nodes, []);
    expect(positions).toHaveLength(2);
  });

  it("groups same-category nodes adjacent within a rank, reusing the same x-slots", () => {
    // All four nodes are unconnected, so dagre places them in a single rank (same y).
    const nodes = [
      makeNode("b-fitness", "Fitness"),
      makeNode("a-reading", "Reading"),
      makeNode("c-fitness", "Fitness"),
      makeNode("d-reading", "Reading"),
    ];
    const before = computeLayout(nodes, []);
    const xSlotsBefore = before.map((p) => p.x).sort((a, b) => a - b);

    const after = computeLayout(nodes, []);
    const byId = new Map(after.map((p) => [p.id, p]));
    const orderedByX = [...after].sort((a, b) => a.x - b.x).map((p) => p.id);
    const categoriesInXOrder = orderedByX.map((id) => nodes.find((n) => n.id === id)!.category);

    // same-category nodes must be adjacent in x-order
    expect(categoriesInXOrder).toEqual(["Fitness", "Fitness", "Reading", "Reading"]);
    // the set of x positions used is unchanged — only the assignment is reordered
    expect(after.map((p) => p.x).sort((a, b) => a - b)).toEqual(xSlotsBefore);
    expect(byId.size).toBe(4);
  });

  it("places uncategorized nodes after categorized ones within a rank", () => {
    const nodes = [makeNode("none1", ""), makeNode("cat1", "Health"), makeNode("none2", "")];
    const positions = computeLayout(nodes, []);
    const orderedByX = [...positions].sort((a, b) => a.x - b.x).map((p) => p.id);
    expect(orderedByX[0]).toBe("cat1");
  });
});
