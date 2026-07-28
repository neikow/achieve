import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";

vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }));
import { getSession } from "@/lib/auth";

import { GET as listNodes, POST as createNode } from "@/app/api/nodes/route";
import { PATCH as patchNode, DELETE as deleteNode } from "@/app/api/nodes/[id]/route";
import { POST as addPrereq } from "@/app/api/nodes/[id]/prerequisites/route";
import { GET as listTabs, POST as createTab } from "@/app/api/tabs/route";
import { PATCH as patchTab, DELETE as deleteTab } from "@/app/api/tabs/[id]/route";
import { GET as tabNodes } from "@/app/api/tabs/[id]/nodes/route";

function req(url: string, init?: RequestInit) {
  return new NextRequest(new URL(url, "http://localhost"), init as never);
}

function jsonReq(url: string, method: string, body?: unknown) {
  return req(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function asSession(userId: string, email: string) {
  vi.mocked(getSession).mockResolvedValue({ userId, email });
}

let userId: string;
let otherUserId: string;

beforeAll(async () => {
  const user = await db.user.create({ data: { email: `tabs-${Date.now()}@test.dev` } });
  const other = await db.user.create({ data: { email: `tabs-other-${Date.now()}@test.dev` } });
  userId = user.id;
  otherUserId = other.id;
});

beforeEach(() => {
  vi.mocked(getSession).mockReset();
});

async function createNodeAs(title: string, patch: Record<string, unknown> = {}) {
  asSession(userId, "a@b.com");
  const res = await createNode(jsonReq("/api/nodes", "POST", { title, ...patch }));
  const { node } = await res.json();
  return node as { id: string; posX: number; posY: number };
}

async function link(nodeId: string, prerequisiteId: string) {
  asSession(userId, "a@b.com");
  await addPrereq(jsonReq(`/api/nodes/${nodeId}/prerequisites`, "POST", { prerequisiteId }), {
    params: Promise.resolve({ id: nodeId }),
  });
}

describe("POST /api/tabs", () => {
  it("401s with no session", async () => {
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "x", nodeIds: ["a", "b"] }));
    expect(res.status).toBe(401);
  });

  it("groups a connected chain into a tab with a nested node at the centroid", async () => {
    const a = await createNodeAs("A", { posX: 0, posY: 0 });
    const b = await createNodeAs("B", { posX: 100, posY: 200 });
    await link(b.id, a.id);

    asSession(userId, "a@b.com");
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "Chain tab", nodeIds: [a.id, b.id] }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.tab.name).toBe("Chain tab");
    expect(body.nestedNode.posX).toBe(50);
    expect(body.nestedNode.posY).toBe(100);

    const mainGraph = await (await listNodes()).json();
    const ids = mainGraph.nodes.map((n: { id: string }) => n.id);
    expect(ids).toContain(body.nestedNode.id);
    expect(ids).not.toContain(a.id);
    expect(ids).not.toContain(b.id);
  });

  it("creates an empty tab when nodeIds is omitted, with the placeholder at the origin", async () => {
    asSession(userId, "a@b.com");
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "Empty subject" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.tab.name).toBe("Empty subject");
    expect(body.nestedNode.posX).toBe(0);
    expect(body.nestedNode.posY).toBe(0);
  });

  it("rejects a lone node (grouping a single node is a no-op)", async () => {
    const a = await createNodeAs("Solo");
    asSession(userId, "a@b.com");
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "x", nodeIds: [a.id] }));
    expect(res.status).toBe(400);
  });

  it("rejects a disjoint selection", async () => {
    const a = await createNodeAs("DisA");
    const b = await createNodeAs("DisB");
    const c = await createNodeAs("DisC");
    const d = await createNodeAs("DisD");
    await link(b.id, a.id);
    await link(d.id, c.id);

    asSession(userId, "a@b.com");
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "Bad", nodeIds: [a.id, b.id, c.id, d.id] }));
    expect(res.status).toBe(400);
  });

  it("rejects a selection with a gap", async () => {
    const a = await createNodeAs("GapA");
    const b = await createNodeAs("GapB");
    const c = await createNodeAs("GapC");
    await link(b.id, a.id);
    await link(c.id, b.id);

    asSession(userId, "a@b.com");
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "Bad", nodeIds: [a.id, c.id] }));
    expect(res.status).toBe(400);
  });

  it("404s if any node belongs to another user", async () => {
    asSession(otherUserId, "o@b.com");
    const otherRes = await createNode(jsonReq("/api/nodes", "POST", { title: "Other's" }));
    const { node: otherNode } = await otherRes.json();
    const mine = await createNodeAs("Mine");

    asSession(userId, "a@b.com");
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "x", nodeIds: [mine.id, otherNode.id] }));
    expect(res.status).toBe(404);
  });

  it("rejects grouping a node that's already in another tab", async () => {
    const a = await createNodeAs("AlreadyA");
    const b = await createNodeAs("AlreadyB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    await createTab(jsonReq("/api/tabs", "POST", { name: "First", nodeIds: [a.id, b.id] }));

    const c = await createNodeAs("AlreadyC");
    await link(c.id, a.id);
    asSession(userId, "a@b.com");
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "Second", nodeIds: [a.id, c.id] }));
    expect(res.status).toBe(400);
  });

  it("derives boundary edges to the nested node without touching the real edge rows", async () => {
    const external = await createNodeAs("External");
    const a = await createNodeAs("BoundaryA");
    const b = await createNodeAs("BoundaryB");
    await link(b.id, a.id);
    await link(a.id, external.id); // a requires external

    asSession(userId, "a@b.com");
    const res = await createTab(jsonReq("/api/tabs", "POST", { name: "Boundary tab", nodeIds: [a.id, b.id] }));
    const { nestedNode } = await res.json();

    const mainGraph = await (await listNodes()).json();
    expect(mainGraph.edges).toContainEqual(
      expect.objectContaining({ nodeId: nestedNode.id, prerequisiteId: external.id })
    );

    const rawEdge = await db.prerequisite.findFirst({ where: { nodeId: a.id, prerequisiteId: external.id } });
    expect(rawEdge).not.toBeNull();
  });
});

describe("GET /api/tabs and /api/tabs/[id]/nodes", () => {
  it("lists tabs with member count and lets you fetch the sub-graph", async () => {
    const a = await createNodeAs("ListA");
    const b = await createNodeAs("ListB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    const created = await (await createTab(jsonReq("/api/tabs", "POST", { name: "List tab", nodeIds: [a.id, b.id] }))).json();

    asSession(userId, "a@b.com");
    const list = await (await listTabs()).json();
    const found = list.tabs.find((t: { id: string }) => t.id === created.tab.id);
    expect(found.memberCount).toBe(2);

    const sub = await tabNodes(req(`/api/tabs/${created.tab.id}/nodes`), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    const subBody = await sub.json();
    expect(subBody.nodes.map((n: { id: string }) => n.id).sort()).toEqual([a.id, b.id].sort());
    expect(subBody.edges).toHaveLength(1);
  });

  it("401s /api/tabs/[id]/nodes with no session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    const res = await tabNodes(req("/api/tabs/whatever/nodes"), { params: Promise.resolve({ id: "whatever" }) });
    expect(res.status).toBe(401);
  });

  it("404s /api/tabs/[id]/nodes for a tab owned by someone else", async () => {
    const a = await createNodeAs("SubOwnA");
    const b = await createNodeAs("SubOwnB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    const created = await (
      await createTab(jsonReq("/api/tabs", "POST", { name: "Sub own", nodeIds: [a.id, b.id] }))
    ).json();

    asSession(otherUserId, "o@b.com");
    const res = await tabNodes(req(`/api/tabs/${created.tab.id}/nodes`), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    expect(res.status).toBe(404);
  });
});

describe("PATCH/DELETE /api/tabs/[id]", () => {
  it("renames the tab and its nested node together", async () => {
    const a = await createNodeAs("RenA");
    const b = await createNodeAs("RenB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    const created = await (await createTab(jsonReq("/api/tabs", "POST", { name: "Old name", nodeIds: [a.id, b.id] }))).json();

    asSession(userId, "a@b.com");
    const res = await patchTab(jsonReq(`/api/tabs/${created.tab.id}`, "PATCH", { name: "New name" }), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    expect(res.status).toBe(200);

    const nestedNode = await db.node.findUnique({ where: { id: created.nestedNode.id } });
    expect(nestedNode?.title).toBe("New name");
  });

  it("rejects a malformed PATCH body", async () => {
    const a = await createNodeAs("MalA");
    const b = await createNodeAs("MalB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    const created = await (await createTab(jsonReq("/api/tabs", "POST", { name: "Mal tab", nodeIds: [a.id, b.id] }))).json();

    asSession(userId, "a@b.com");
    const res = await patchTab(jsonReq(`/api/tabs/${created.tab.id}`, "PATCH", { name: "" }), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    expect(res.status).toBe(400);
  });

  it("toggles pinned", async () => {
    const a = await createNodeAs("PinA");
    const b = await createNodeAs("PinB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    const created = await (await createTab(jsonReq("/api/tabs", "POST", { name: "Pin tab", nodeIds: [a.id, b.id] }))).json();

    asSession(userId, "a@b.com");
    const res = await patchTab(jsonReq(`/api/tabs/${created.tab.id}`, "PATCH", { pinned: true }), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    const body = await res.json();
    expect(body.tab.pinned).toBe(true);
  });

  it("404s PATCH/DELETE for a tab owned by another user", async () => {
    const a = await createNodeAs("OwnA");
    const b = await createNodeAs("OwnB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    const created = await (await createTab(jsonReq("/api/tabs", "POST", { name: "Owned", nodeIds: [a.id, b.id] }))).json();

    asSession(otherUserId, "o@b.com");
    const patchRes = await patchTab(jsonReq(`/api/tabs/${created.tab.id}`, "PATCH", { pinned: true }), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    expect(patchRes.status).toBe(404);

    const delRes = await deleteTab(req(`/api/tabs/${created.tab.id}`, { method: "DELETE" }), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    expect(delRes.status).toBe(404);
  });

  it("ungroups: members return to the main graph, nested node is gone, real edges untouched", async () => {
    const external = await createNodeAs("UngroupExternal");
    const a = await createNodeAs("UngroupA");
    const b = await createNodeAs("UngroupB");
    await link(b.id, a.id);
    await link(a.id, external.id);

    asSession(userId, "a@b.com");
    const created = await (
      await createTab(jsonReq("/api/tabs", "POST", { name: "Ungroup tab", nodeIds: [a.id, b.id] }))
    ).json();

    asSession(userId, "a@b.com");
    const res = await deleteTab(req(`/api/tabs/${created.tab.id}`, { method: "DELETE" }), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    expect(res.status).toBe(200);

    const mainGraph = await (await listNodes()).json();
    const ids = mainGraph.nodes.map((n: { id: string }) => n.id);
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
    expect(ids).not.toContain(created.nestedNode.id);
    expect(mainGraph.edges).toContainEqual(expect.objectContaining({ nodeId: a.id, prerequisiteId: external.id }));
    expect(mainGraph.edges).toContainEqual(expect.objectContaining({ nodeId: b.id, prerequisiteId: a.id }));

    const nestedStillThere = await db.node.findUnique({ where: { id: created.nestedNode.id } });
    expect(nestedStillThere).toBeNull();
  });

  it("deletes: tab, nested node, and every member are gone, boundary edges cascade away", async () => {
    const external = await createNodeAs("DeleteExternal");
    const a = await createNodeAs("DeleteA");
    const b = await createNodeAs("DeleteB");
    await link(b.id, a.id);
    await link(a.id, external.id);

    asSession(userId, "a@b.com");
    const created = await (
      await createTab(jsonReq("/api/tabs", "POST", { name: "Delete tab", nodeIds: [a.id, b.id] }))
    ).json();

    asSession(userId, "a@b.com");
    const res = await deleteTab(req(`/api/tabs/${created.tab.id}?mode=delete`, { method: "DELETE" }), {
      params: Promise.resolve({ id: created.tab.id }),
    });
    expect(res.status).toBe(200);

    expect(await db.node.findUnique({ where: { id: a.id } })).toBeNull();
    expect(await db.node.findUnique({ where: { id: b.id } })).toBeNull();
    expect(await db.node.findUnique({ where: { id: created.nestedNode.id } })).toBeNull();
    expect(await db.tab.findUnique({ where: { id: created.tab.id } })).toBeNull();
    expect(await db.node.findUnique({ where: { id: external.id } })).not.toBeNull();

    const remainingEdges = await db.prerequisite.findMany({
      where: { OR: [{ nodeId: { in: [a.id, b.id] } }, { prerequisiteId: { in: [a.id, b.id] } }] },
    });
    expect(remainingEdges).toHaveLength(0);
  });
});

describe("tab completion aggregation", () => {
  it("marks the nested node complete only once every member is complete, and un-marks it if one is reopened", async () => {
    const a = await createNodeAs("CompA");
    const b = await createNodeAs("CompB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    const created = await (await createTab(jsonReq("/api/tabs", "POST", { name: "Comp tab", nodeIds: [a.id, b.id] }))).json();

    asSession(userId, "a@b.com");
    await patchNode(jsonReq(`/api/nodes/${a.id}`, "PATCH", { completed: true }), { params: Promise.resolve({ id: a.id }) });
    let nested = await db.node.findUnique({ where: { id: created.nestedNode.id } });
    expect(nested?.completedAt).toBeNull();

    await patchNode(jsonReq(`/api/nodes/${b.id}`, "PATCH", { completed: true }), { params: Promise.resolve({ id: b.id }) });
    nested = await db.node.findUnique({ where: { id: created.nestedNode.id } });
    expect(nested?.completedAt).not.toBeNull();

    await patchNode(jsonReq(`/api/nodes/${a.id}`, "PATCH", { completed: false }), { params: Promise.resolve({ id: a.id }) });
    nested = await db.node.findUnique({ where: { id: created.nestedNode.id } });
    expect(nested?.completedAt).toBeNull();
  });

  it("recomputes completion when a member is deleted", async () => {
    const a = await createNodeAs("DelCompA");
    const b = await createNodeAs("DelCompB");
    await link(b.id, a.id);
    asSession(userId, "a@b.com");
    const created = await (await createTab(jsonReq("/api/tabs", "POST", { name: "Del comp tab", nodeIds: [a.id, b.id] }))).json();

    asSession(userId, "a@b.com");
    await patchNode(jsonReq(`/api/nodes/${a.id}`, "PATCH", { completed: true }), { params: Promise.resolve({ id: a.id }) });
    let nested = await db.node.findUnique({ where: { id: created.nestedNode.id } });
    expect(nested?.completedAt).toBeNull();

    await deleteNode(req(`/api/nodes/${b.id}`, { method: "DELETE" }), { params: Promise.resolve({ id: b.id }) });
    nested = await db.node.findUnique({ where: { id: created.nestedNode.id } });
    expect(nested?.completedAt).not.toBeNull();
  });
});
