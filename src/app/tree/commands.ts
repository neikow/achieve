import type { ApiNode, ApiEdge } from "./types";

export type TreeState = { nodes: ApiNode[]; edges: ApiEdge[] };
export type SetTreeState = (updater: (prev: TreeState) => TreeState) => void;

export type CommandDeps = {
  setState: SetTreeState;
  onError: (message: string) => void;
};

export type Command = {
  redo: () => void;
  undo: () => void;
};

export type NodeFieldPatch = Partial<
  Pick<ApiNode, "title" | "notes" | "category" | "tags" | "dueDate" | "icon" | "posX" | "posY">
> & { completed?: boolean };

/** Returns true on success. On failure, reports `"<context>: <server message>"` via onError. */
async function request(deps: CommandDeps, url: string, init: RequestInit | undefined, context: string): Promise<boolean> {
  try {
    const res = await fetch(url, init);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      deps.onError(`${context}: ${body.error ?? `request failed (${res.status})`}`);
      return false;
    }
    await res.json().catch(() => null);
    return true;
  } catch {
    deps.onError(`${context}: network error, change was not saved`);
    return false;
  }
}

function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

/** Human label for a field patch, used to make rollback/error toasts specific to the action taken. */
function describePatch(patch: NodeFieldPatch): string {
  if (patch.completed === true) return "Mark complete";
  if (patch.completed === false) return "Mark incomplete";
  if (patch.posX !== undefined || patch.posY !== undefined) return "Move node";
  return "Save changes";
}

export function applyNodePatch(node: ApiNode, patch: NodeFieldPatch): ApiNode {
  const { completed, ...fields } = patch;
  return {
    ...node,
    ...fields,
    ...(completed === true ? { completedAt: new Date().toISOString() } : {}),
    ...(completed === false ? { completedAt: null } : {}),
  };
}

/** Diff a proposed patch against a node's current fields, dropping any values that are unchanged. */
export function buildFieldPatchDiff(
  current: ApiNode,
  patch: NodeFieldPatch
): { prev: NodeFieldPatch; next: NodeFieldPatch } {
  const prev: NodeFieldPatch = {};
  const next: NodeFieldPatch = {};

  if (patch.completed !== undefined) {
    const wasCompleted = current.completedAt !== null;
    if (patch.completed !== wasCompleted) {
      prev.completed = wasCompleted;
      next.completed = patch.completed;
    }
  }
  if (patch.title !== undefined && patch.title !== current.title) {
    prev.title = current.title;
    next.title = patch.title;
  }
  if (patch.notes !== undefined && patch.notes !== current.notes) {
    prev.notes = current.notes;
    next.notes = patch.notes;
  }
  if (patch.category !== undefined && patch.category !== current.category) {
    prev.category = current.category;
    next.category = patch.category;
  }
  if (patch.tags !== undefined && JSON.stringify(patch.tags) !== JSON.stringify(current.tags)) {
    prev.tags = current.tags;
    next.tags = patch.tags;
  }
  if (patch.dueDate !== undefined && patch.dueDate !== current.dueDate) {
    prev.dueDate = current.dueDate;
    next.dueDate = patch.dueDate;
  }
  if (patch.icon !== undefined && patch.icon !== current.icon) {
    prev.icon = current.icon;
    next.icon = patch.icon;
  }
  if (patch.posX !== undefined && patch.posX !== current.posX) {
    prev.posX = current.posX;
    next.posX = patch.posX;
  }
  if (patch.posY !== undefined && patch.posY !== current.posY) {
    prev.posY = current.posY;
    next.posY = patch.posY;
  }

  return { prev, next };
}

function createNodeBody(node: ApiNode, tabId?: string) {
  return {
    id: node.id,
    title: node.title,
    notes: node.notes,
    category: node.category,
    tags: node.tags,
    dueDate: node.dueDate,
    icon: node.icon,
    posX: node.posX,
    posY: node.posY,
    ...(tabId ? { tabId } : {}),
  };
}

/** Combine several commands into a single undo/redo step. */
export function combineCommands(commands: Command[]): Command {
  return {
    redo: () => {
      for (const cmd of commands) cmd.redo();
    },
    undo: () => {
      for (let i = commands.length - 1; i >= 0; i--) commands[i].undo();
    },
  };
}

export function createNodeCommand(deps: CommandDeps, node: ApiNode, tabId?: string): Command {
  function applyLocal() {
    deps.setState((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
  }
  function revertLocal() {
    deps.setState((prev) => ({
      nodes: prev.nodes.filter((n) => n.id !== node.id),
      edges: prev.edges.filter((e) => e.nodeId !== node.id && e.prerequisiteId !== node.id),
    }));
  }
  return {
    redo: () => {
      applyLocal();
      void request(deps, "/api/nodes", jsonInit("POST", createNodeBody(node, tabId)), "Create node").then((ok) => {
        if (!ok) revertLocal();
      });
    },
    undo: () => {
      revertLocal();
      void request(deps, `/api/nodes/${node.id}`, { method: "DELETE" }, "Remove node");
    },
  };
}

export function deleteNodeCommand(deps: CommandDeps, node: ApiNode, incidentEdges: ApiEdge[], tabId?: string): Command {
  function applyLocal() {
    deps.setState((prev) => ({
      nodes: prev.nodes.filter((n) => n.id !== node.id),
      edges: prev.edges.filter((e) => e.nodeId !== node.id && e.prerequisiteId !== node.id),
    }));
  }
  function revertLocal() {
    deps.setState((prev) => ({
      nodes: [...prev.nodes, node],
      edges: [...prev.edges, ...incidentEdges],
    }));
  }
  return {
    redo: () => {
      applyLocal();
      void request(deps, `/api/nodes/${node.id}`, { method: "DELETE" }, "Delete node").then((ok) => {
        if (!ok) revertLocal();
      });
    },
    undo: () => {
      revertLocal();
      void (async () => {
        const created = await request(deps, "/api/nodes", jsonInit("POST", createNodeBody(node, tabId)), "Restore node");
        if (!created) return;
        if (node.completedAt) {
          await request(deps, `/api/nodes/${node.id}`, jsonInit("PATCH", { completed: true }), "Restore node");
        }
        for (const edge of incidentEdges) {
          await request(
            deps,
            `/api/nodes/${edge.nodeId}/prerequisites`,
            jsonInit("POST", { prerequisiteId: edge.prerequisiteId }),
            "Restore link"
          );
        }
      })();
    },
  };
}

export function updateNodeCommand(
  deps: CommandDeps,
  nodeId: string,
  prevPatch: NodeFieldPatch,
  nextPatch: NodeFieldPatch
): Command {
  function apply(patch: NodeFieldPatch) {
    deps.setState((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === nodeId ? applyNodePatch(n, patch) : n)),
    }));
  }
  return {
    redo: () => {
      apply(nextPatch);
      const context = describePatch(nextPatch);
      void request(deps, `/api/nodes/${nodeId}`, jsonInit("PATCH", nextPatch), context).then((ok) => {
        if (!ok) apply(prevPatch);
      });
    },
    undo: () => {
      apply(prevPatch);
      void request(deps, `/api/nodes/${nodeId}`, jsonInit("PATCH", prevPatch), describePatch(prevPatch));
    },
  };
}

/** One undo step covering a batch reposition of multiple nodes (e.g. auto-layout). */
export function batchUpdateNodesCommand(
  deps: CommandDeps,
  updates: { id: string; prev: NodeFieldPatch; next: NodeFieldPatch }[]
): Command {
  function apply(pick: "prev" | "next") {
    deps.setState((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        const update = updates.find((u) => u.id === n.id);
        return update ? applyNodePatch(n, update[pick]) : n;
      }),
    }));
  }
  return {
    redo: () => {
      apply("next");
      for (const u of updates) {
        void request(deps, `/api/nodes/${u.id}`, jsonInit("PATCH", u.next), "Auto-arrange").then((ok) => {
          if (!ok) {
            deps.setState((prev) => ({
              ...prev,
              nodes: prev.nodes.map((n) => (n.id === u.id ? applyNodePatch(n, u.prev) : n)),
            }));
          }
        });
      }
    },
    undo: () => {
      apply("prev");
      for (const u of updates) void request(deps, `/api/nodes/${u.id}`, jsonInit("PATCH", u.prev), "Auto-arrange");
    },
  };
}

export function addEdgeCommand(deps: CommandDeps, nodeId: string, prerequisiteId: string): Command {
  const edge: ApiEdge = { id: `${nodeId}:${prerequisiteId}`, nodeId, prerequisiteId };
  function applyLocal() {
    deps.setState((prev) => ({ ...prev, edges: [...prev.edges, edge] }));
  }
  function revertLocal() {
    deps.setState((prev) => ({
      ...prev,
      edges: prev.edges.filter((e) => !(e.nodeId === nodeId && e.prerequisiteId === prerequisiteId)),
    }));
  }
  return {
    redo: () => {
      applyLocal();
      void request(
        deps,
        `/api/nodes/${nodeId}/prerequisites`,
        jsonInit("POST", { prerequisiteId }),
        "Link nodes"
      ).then((ok) => {
        if (!ok) revertLocal();
      });
    },
    undo: () => {
      revertLocal();
      void request(deps, `/api/nodes/${nodeId}/prerequisites`, jsonInit("DELETE", { prerequisiteId }), "Unlink nodes");
    },
  };
}

export function removeEdgeCommand(deps: CommandDeps, nodeId: string, prerequisiteId: string): Command {
  const inverse = addEdgeCommand(deps, nodeId, prerequisiteId);
  return { redo: inverse.undo, undo: inverse.redo };
}

export function duplicateNodeCommand(deps: CommandDeps, source: ApiNode, tabId?: string): Command {
  const duplicate: ApiNode = {
    ...source,
    id: crypto.randomUUID(),
    title: `${source.title} (copy)`,
    posX: source.posX + 40,
    posY: source.posY + 40,
    completedAt: null,
  };
  return createNodeCommand(deps, duplicate, tabId);
}
