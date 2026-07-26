import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ApiNode, ApiEdge } from "@/app/tree/types";
import {
  createNodeCommand,
  deleteNodeCommand,
  updateNodeCommand,
  batchUpdateNodesCommand,
  addEdgeCommand,
  removeEdgeCommand,
  duplicateNodeCommand,
  combineCommands,
  applyNodePatch,
  buildFieldPatchDiff,
  type TreeState,
  type CommandDeps,
} from "@/app/tree/commands";

function makeNode(overrides: Partial<ApiNode> = {}): ApiNode {
  return {
    id: "n1",
    userId: "u1",
    title: "Node",
    notes: "",
    category: "",
    points: 0,
    dueDate: null,
    icon: "",
    posX: 0,
    posY: 0,
    completedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeDeps(initial: TreeState) {
  let state = initial;
  const setState = vi.fn((updater: (prev: TreeState) => TreeState) => {
    state = updater(state);
  });
  const onError = vi.fn();
  const deps: CommandDeps = { setState, onError };
  return { deps, getState: () => state, onError };
}

beforeEach(() => {
  vi.restoreAllMocks();
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }) as unknown as typeof fetch;
});

describe("applyNodePatch", () => {
  it("merges plain fields and maps completed to completedAt", () => {
    const node = makeNode();
    expect(applyNodePatch(node, { title: "New" }).title).toBe("New");
    expect(applyNodePatch(node, { completed: true }).completedAt).not.toBeNull();
    expect(applyNodePatch({ ...node, completedAt: "x" }, { completed: false }).completedAt).toBeNull();
  });
});

describe("buildFieldPatchDiff", () => {
  it("returns empty prev/next when nothing changed", () => {
    const node = makeNode({ title: "Same" });
    const { prev, next } = buildFieldPatchDiff(node, { title: "Same" });
    expect(prev).toEqual({});
    expect(next).toEqual({});
  });

  it("diffs every editable field independently", () => {
    const node = makeNode({
      title: "A",
      notes: "n",
      category: "c",
      points: 1,
      dueDate: "2026-01-01T00:00:00.000Z",
      icon: "🎯",
      posX: 1,
      posY: 2,
    });
    const { prev, next } = buildFieldPatchDiff(node, {
      title: "B",
      notes: "n2",
      category: "c2",
      points: 2,
      dueDate: "2026-02-01T00:00:00.000Z",
      icon: "🚀",
      posX: 10,
      posY: 20,
    });
    expect(next).toEqual({
      title: "B",
      notes: "n2",
      category: "c2",
      points: 2,
      dueDate: "2026-02-01T00:00:00.000Z",
      icon: "🚀",
      posX: 10,
      posY: 20,
    });
    expect(prev).toEqual({
      title: "A",
      notes: "n",
      category: "c",
      points: 1,
      dueDate: "2026-01-01T00:00:00.000Z",
      icon: "🎯",
      posX: 1,
      posY: 2,
    });
  });

  it("diffs the completed flag against completedAt, skipping a no-op toggle", () => {
    const incomplete = makeNode({ completedAt: null });
    const { prev, next } = buildFieldPatchDiff(incomplete, { completed: true });
    expect(prev).toEqual({ completed: false });
    expect(next).toEqual({ completed: true });

    const alreadyIncomplete = buildFieldPatchDiff(incomplete, { completed: false });
    expect(alreadyIncomplete.next).toEqual({});
  });
});

describe("createNodeCommand", () => {
  it("redo adds the node locally and POSTs it; undo removes it and DELETEs", () => {
    const { deps, getState } = makeDeps({ nodes: [], edges: [] });
    const node = makeNode();
    const cmd = createNodeCommand(deps, node);

    cmd.redo();
    expect(getState().nodes).toEqual([node]);
    expect(fetch).toHaveBeenCalledWith("/api/nodes", expect.objectContaining({ method: "POST" }));

    cmd.undo();
    expect(getState().nodes).toEqual([]);
    expect(fetch).toHaveBeenCalledWith(`/api/nodes/${node.id}`, expect.objectContaining({ method: "DELETE" }));
  });

  it("also strips any edges incident to the node on undo", () => {
    const node = makeNode({ id: "a" });
    const unrelatedEdge: ApiEdge = { id: "e0", nodeId: "x", prerequisiteId: "y" };
    const incidentEdge: ApiEdge = { id: "e1", nodeId: "a", prerequisiteId: "z" };
    const { deps, getState } = makeDeps({ nodes: [], edges: [unrelatedEdge, incidentEdge] });

    const cmd = createNodeCommand(deps, node);
    cmd.redo();
    cmd.undo();

    expect(getState().edges).toEqual([unrelatedEdge]);
  });

  it("reports a contextual error and rolls back local state when the request fails", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: "boom" }),
    }) as unknown as typeof fetch;
    const { deps, getState, onError } = makeDeps({ nodes: [], edges: [] });
    const node = makeNode();
    createNodeCommand(deps, node).redo();

    expect(getState().nodes).toEqual([node]);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith("Create node: boom"));
    expect(getState().nodes).toEqual([]);
  });

  it("reports a network error and rolls back when fetch itself rejects", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    const { deps, getState, onError } = makeDeps({ nodes: [], edges: [] });
    const node = makeNode();
    createNodeCommand(deps, node).redo();

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith("Create node: network error, change was not saved"));
    expect(getState().nodes).toEqual([]);
  });
});

describe("deleteNodeCommand", () => {
  it("redo removes the node and its incident edges; undo restores both", async () => {
    const node = makeNode({ id: "a" });
    const other = makeNode({ id: "b" });
    const edgeIn: ApiEdge = { id: "e1", nodeId: "a", prerequisiteId: "b" };
    const edgeOut: ApiEdge = { id: "e2", nodeId: "b", prerequisiteId: "a" };
    const { deps, getState } = makeDeps({ nodes: [node, other], edges: [edgeIn, edgeOut] });

    const cmd = deleteNodeCommand(deps, node, [edgeIn, edgeOut]);
    cmd.redo();
    expect(getState().nodes.map((n) => n.id)).toEqual(["b"]);
    expect(getState().edges).toEqual([]);

    cmd.undo();
    expect(getState().nodes.map((n) => n.id).sort()).toEqual(["a", "b"]);
    expect(getState().edges).toHaveLength(2);
  });

  it("undo re-marks the node complete if it was completed, and relinks prerequisites", async () => {
    const node = makeNode({ id: "a", completedAt: "2026-01-01T00:00:00.000Z" });
    const edge: ApiEdge = { id: "e1", nodeId: "a", prerequisiteId: "b" };
    const { deps } = makeDeps({ nodes: [node], edges: [edge] });
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;

    deleteNodeCommand(deps, node, [edge]).undo();
    await vi.waitFor(() => {
      const urls = fetchMock.mock.calls.map((c: unknown[]) => c[0]);
      expect(urls).toContain("/api/nodes");
      expect(urls).toContain("/api/nodes/a");
      expect(urls).toContain("/api/nodes/a/prerequisites");
    });
    const completeCall = fetchMock.mock.calls.find((c: unknown[]) => c[0] === "/api/nodes/a");
    expect(JSON.parse((completeCall![1] as RequestInit).body as string)).toEqual({ completed: true });
  });
});

describe("updateNodeCommand", () => {
  it("redo/undo apply and revert a field patch", () => {
    const node = makeNode({ title: "Original" });
    const { deps, getState } = makeDeps({ nodes: [node], edges: [] });
    const cmd = updateNodeCommand(deps, node.id, { title: "Original" }, { title: "Changed" });

    cmd.redo();
    expect(getState().nodes[0].title).toBe("Changed");
    cmd.undo();
    expect(getState().nodes[0].title).toBe("Original");
  });

  it("labels the error with the specific action (mark complete) and rolls back on failure", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: "Complete prerequisites first" }),
    }) as unknown as typeof fetch;
    const node = makeNode({ id: "a", completedAt: null });
    const { deps, getState, onError } = makeDeps({ nodes: [node], edges: [] });

    updateNodeCommand(deps, "a", { completed: false }, { completed: true }).redo();

    expect(getState().nodes[0].completedAt).not.toBeNull();
    await vi.waitFor(() =>
      expect(onError).toHaveBeenCalledWith("Mark complete: Complete prerequisites first")
    );
    expect(getState().nodes[0].completedAt).toBeNull();
  });

  it("labels a position-only patch as 'Move node'", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "server error" }),
    }) as unknown as typeof fetch;
    const node = makeNode({ id: "a", posX: 0, posY: 0 });
    const { deps, onError } = makeDeps({ nodes: [node], edges: [] });

    updateNodeCommand(deps, "a", { posX: 0, posY: 0 }, { posX: 5, posY: 5 }).redo();

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith("Move node: server error"));
  });
});

describe("batchUpdateNodesCommand", () => {
  it("applies and reverts positions for multiple nodes as one step", () => {
    const a = makeNode({ id: "a", posX: 0, posY: 0 });
    const b = makeNode({ id: "b", posX: 100, posY: 100 });
    const { deps, getState } = makeDeps({ nodes: [a, b], edges: [] });

    const cmd = batchUpdateNodesCommand(deps, [
      { id: "a", prev: { posX: 0, posY: 0 }, next: { posX: 10, posY: 20 } },
      { id: "b", prev: { posX: 100, posY: 100 }, next: { posX: 210, posY: 220 } },
    ]);

    cmd.redo();
    expect(getState().nodes.map((n) => [n.posX, n.posY])).toEqual([
      [10, 20],
      [210, 220],
    ]);
    cmd.undo();
    expect(getState().nodes.map((n) => [n.posX, n.posY])).toEqual([
      [0, 0],
      [100, 100],
    ]);
  });

  it("rolls back only the node whose PATCH failed", async () => {
    const a = makeNode({ id: "a", posX: 0, posY: 0 });
    const b = makeNode({ id: "b", posX: 100, posY: 100 });
    const { deps, getState, onError } = makeDeps({ nodes: [a, b], edges: [] });

    global.fetch = vi.fn((url: string) => {
      if (url === "/api/nodes/b") {
        return Promise.resolve({ ok: false, status: 500, json: async () => ({ error: "boom" }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    }) as unknown as typeof fetch;

    batchUpdateNodesCommand(deps, [
      { id: "a", prev: { posX: 0, posY: 0 }, next: { posX: 10, posY: 20 } },
      { id: "b", prev: { posX: 100, posY: 100 }, next: { posX: 210, posY: 220 } },
    ]).redo();

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith("Auto-arrange: boom"));
    expect(getState().nodes.map((n) => [n.id, n.posX, n.posY])).toEqual([
      ["a", 10, 20],
      ["b", 100, 100],
    ]);
  });
});

describe("addEdgeCommand / removeEdgeCommand", () => {
  it("are exact inverses of each other", () => {
    const { deps, getState } = makeDeps({ nodes: [], edges: [] });
    const add = addEdgeCommand(deps, "child", "parent");

    add.redo();
    expect(getState().edges).toEqual([{ id: "child:parent", nodeId: "child", prerequisiteId: "parent" }]);
    expect(fetch).toHaveBeenCalledWith(
      "/api/nodes/child/prerequisites",
      expect.objectContaining({ method: "POST" })
    );

    add.undo();
    expect(getState().edges).toEqual([]);
    expect(fetch).toHaveBeenCalledWith(
      "/api/nodes/child/prerequisites",
      expect.objectContaining({ method: "DELETE" })
    );

    const remove = removeEdgeCommand(deps, "child", "parent");
    remove.redo();
    expect(getState().edges).toEqual([]);
    remove.undo();
    expect(getState().edges).toEqual([{ id: "child:parent", nodeId: "child", prerequisiteId: "parent" }]);
  });
});

describe("duplicateNodeCommand", () => {
  it("creates a copy with a new id, offset position, reset completion, and title suffix", () => {
    const source = makeNode({ id: "orig", title: "Learn X", posX: 5, posY: 5, completedAt: "2026-01-01" });
    const { deps, getState } = makeDeps({ nodes: [source], edges: [] });

    duplicateNodeCommand(deps, source).redo();
    const [, copy] = getState().nodes;
    expect(copy.id).not.toBe("orig");
    expect(copy.title).toBe("Learn X (copy)");
    expect(copy.posX).toBe(45);
    expect(copy.posY).toBe(45);
    expect(copy.completedAt).toBeNull();
  });
});

describe("combineCommands", () => {
  it("runs redo in order and undo in reverse order", () => {
    const calls: string[] = [];
    const a = { redo: () => calls.push("a-redo"), undo: () => calls.push("a-undo") };
    const b = { redo: () => calls.push("b-redo"), undo: () => calls.push("b-undo") };

    const combined = combineCommands([a, b]);
    combined.redo();
    combined.undo();

    expect(calls).toEqual(["a-redo", "b-redo", "b-undo", "a-undo"]);
  });
});
