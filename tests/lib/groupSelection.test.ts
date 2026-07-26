import { describe, it, expect } from "vitest";
import { isSelectionGroupable, type GraphEdge } from "@/lib/groupSelection";

describe("isSelectionGroupable", () => {
  it("rejects fewer than 2 nodes", () => {
    expect(isSelectionGroupable([], [])).toBe(false);
    expect(isSelectionGroupable(["a"], [])).toBe(false);
  });

  it("accepts a simple connected chain", () => {
    // a -> b -> c (b requires a, c requires b)
    const edges: GraphEdge[] = [
      { nodeId: "b", prerequisiteId: "a" },
      { nodeId: "c", prerequisiteId: "b" },
    ];
    expect(isSelectionGroupable(["a", "b", "c"], edges)).toBe(true);
  });

  it("accepts a branching tree (diamond) selection", () => {
    // a -> b, a -> c, b -> d, c -> d
    const edges: GraphEdge[] = [
      { nodeId: "b", prerequisiteId: "a" },
      { nodeId: "c", prerequisiteId: "a" },
      { nodeId: "d", prerequisiteId: "b" },
      { nodeId: "d", prerequisiteId: "c" },
    ];
    expect(isSelectionGroupable(["a", "b", "c", "d"], edges)).toBe(true);
  });

  it("rejects two disjoint pairs", () => {
    const edges: GraphEdge[] = [
      { nodeId: "b", prerequisiteId: "a" },
      { nodeId: "d", prerequisiteId: "c" },
    ];
    expect(isSelectionGroupable(["a", "b", "c", "d"], edges)).toBe(false);
  });

  it("rejects a selection with a gap (unselected node in between)", () => {
    // a -> b -> c, only b is NOT selected — a and c have no direct edge in
    // the induced subgraph, so they land in separate components.
    const edges: GraphEdge[] = [
      { nodeId: "b", prerequisiteId: "a" },
      { nodeId: "c", prerequisiteId: "b" },
    ];
    expect(isSelectionGroupable(["a", "c"], edges)).toBe(false);
  });

  it("ignores edges to nodes outside the selection (boundary edges are fine)", () => {
    // external -> a -> b, selecting only a and b should still be groupable
    const edges: GraphEdge[] = [
      { nodeId: "a", prerequisiteId: "external" },
      { nodeId: "b", prerequisiteId: "a" },
    ];
    expect(isSelectionGroupable(["a", "b"], edges)).toBe(true);
  });

  it("is order-independent with respect to the starting node", () => {
    const edges: GraphEdge[] = [
      { nodeId: "b", prerequisiteId: "a" },
      { nodeId: "c", prerequisiteId: "b" },
    ];
    expect(isSelectionGroupable(["c", "a", "b"], edges)).toBe(true);
  });
});
