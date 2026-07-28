import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";

vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }));
import { getSession } from "@/lib/auth";

import { GET as listNodes, POST as createNode } from "@/app/api/nodes/route";
import { PATCH as patchNode, DELETE as deleteNode } from "@/app/api/nodes/[id]/route";
import { POST as addPrereq, DELETE as removePrereq } from "@/app/api/nodes/[id]/prerequisites/route";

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
  const user = await db.user.create({ data: { email: `nodes-${Date.now()}@test.dev` } });
  const other = await db.user.create({ data: { email: `nodes-other-${Date.now()}@test.dev` } });
  userId = user.id;
  otherUserId = other.id;
});

beforeEach(() => {
  vi.mocked(getSession).mockReset();
});

describe("GET/POST /api/nodes", () => {
  it("401s when there is no session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    const res = await listNodes();
    expect(res.status).toBe(401);
  });

  it("creates a node and returns it scoped to the caller", async () => {
    asSession(userId, "a@b.com");
    const res = await createNode(jsonReq("/api/nodes", "POST", { title: "Learn TypeScript" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.node.title).toBe("Learn TypeScript");
    expect(body.node.userId).toBe(userId);
  });

  it("accepts an empty title (new nodes start untitled)", async () => {
    asSession(userId, "a@b.com");
    const res = await createNode(jsonReq("/api/nodes", "POST", { title: "" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.node.title).toBe("");
  });

  it("rejects an icon key outside the curated set, accepts one from it", async () => {
    asSession(userId, "a@b.com");
    const rejected = await createNode(jsonReq("/api/nodes", "POST", { title: "Bad icon", icon: "🎯" }));
    expect(rejected.status).toBe(400);

    const accepted = await createNode(jsonReq("/api/nodes", "POST", { title: "Good icon", icon: "rocket" }));
    expect(accepted.status).toBe(201);
    const body = await accepted.json();
    expect(body.node.icon).toBe("rocket");
  });

  it("honors a client-supplied id for optimistic UI", async () => {
    asSession(userId, "a@b.com");
    const clientId = `client-${crypto.randomUUID()}`;
    const res = await createNode(jsonReq("/api/nodes", "POST", { id: clientId, title: "Client id node" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.node.id).toBe(clientId);

    const stored = await db.node.findUnique({ where: { id: clientId } });
    expect(stored?.title).toBe("Client id node");
  });

  it("404s creating a node with a tabId that doesn't belong to the caller", async () => {
    asSession(userId, "a@b.com");
    const res = await createNode(jsonReq("/api/nodes", "POST", { title: "Bad tab", tabId: "nonexistent-tab" }));
    expect(res.status).toBe(404);
  });

  it("401s creating a node with no session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    const res = await createNode(jsonReq("/api/nodes", "POST", { title: "Nope" }));
    expect(res.status).toBe(401);
  });

  it("stores a provided dueDate", async () => {
    asSession(userId, "a@b.com");
    const due = new Date("2027-01-01T00:00:00.000Z").toISOString();
    const res = await createNode(jsonReq("/api/nodes", "POST", { title: "Timed", dueDate: due }));
    const body = await res.json();
    expect(body.node.dueDate).toBe(due);
  });

  it("only lists nodes and edges belonging to the caller", async () => {
    asSession(userId, "a@b.com");
    await createNode(jsonReq("/api/nodes", "POST", { title: "Mine" }));

    asSession(otherUserId, "o@b.com");
    await createNode(jsonReq("/api/nodes", "POST", { title: "Theirs" }));

    asSession(userId, "a@b.com");
    const res = await listNodes();
    const body = await res.json();
    expect(body.nodes.every((n: { userId: string }) => n.userId === userId)).toBe(true);
    expect(body.nodes.some((n: { title: string }) => n.title === "Theirs")).toBe(false);
  });
});

describe("PATCH/DELETE /api/nodes/[id]", () => {
  it("404s when updating a node owned by someone else", async () => {
    asSession(otherUserId, "o@b.com");
    const created = await createNode(jsonReq("/api/nodes", "POST", { title: "Not yours" }));
    const { node } = await created.json();

    asSession(userId, "a@b.com");
    const res = await patchNode(jsonReq(`/api/nodes/${node.id}`, "PATCH", { title: "Hijacked" }), {
      params: Promise.resolve({ id: node.id }),
    });
    expect(res.status).toBe(404);
  });

  it("rejects marking a node complete while a prerequisite is incomplete, allows it once satisfied", async () => {
    asSession(userId, "a@b.com");
    const aRes = await createNode(jsonReq("/api/nodes", "POST", { title: "Prereq" }));
    const bRes = await createNode(jsonReq("/api/nodes", "POST", { title: "Dependent" }));
    const { node: a } = await aRes.json();
    const { node: b } = await bRes.json();

    const linkRes = await addPrereq(jsonReq(`/api/nodes/${b.id}/prerequisites`, "POST", { prerequisiteId: a.id }), {
      params: Promise.resolve({ id: b.id }),
    });
    expect(linkRes.status).toBe(201);

    const blockedRes = await patchNode(jsonReq(`/api/nodes/${b.id}`, "PATCH", { completed: true }), {
      params: Promise.resolve({ id: b.id }),
    });
    expect(blockedRes.status).toBe(400);

    await patchNode(jsonReq(`/api/nodes/${a.id}`, "PATCH", { completed: true }), {
      params: Promise.resolve({ id: a.id }),
    });

    const okRes = await patchNode(jsonReq(`/api/nodes/${b.id}`, "PATCH", { completed: true }), {
      params: Promise.resolve({ id: b.id }),
    });
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.node.completedAt).not.toBeNull();
  });

  it("deletes a node it owns and 404s on repeat delete", async () => {
    asSession(userId, "a@b.com");
    const created = await createNode(jsonReq("/api/nodes", "POST", { title: "Disposable" }));
    const { node } = await created.json();

    const res = await deleteNode(req(`/api/nodes/${node.id}`, { method: "DELETE" }), {
      params: Promise.resolve({ id: node.id }),
    });
    expect(res.status).toBe(200);

    const again = await deleteNode(req(`/api/nodes/${node.id}`, { method: "DELETE" }), {
      params: Promise.resolve({ id: node.id }),
    });
    expect(again.status).toBe(404);
  });

  it("401s on PATCH and DELETE with no session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    const patchRes = await patchNode(jsonReq("/api/nodes/whatever", "PATCH", { title: "x" }), {
      params: Promise.resolve({ id: "whatever" }),
    });
    expect(patchRes.status).toBe(401);

    const delRes = await deleteNode(req("/api/nodes/whatever", { method: "DELETE" }), {
      params: Promise.resolve({ id: "whatever" }),
    });
    expect(delRes.status).toBe(401);
  });

  it("rejects a malformed PATCH body", async () => {
    asSession(userId, "a@b.com");
    const created = await createNode(jsonReq("/api/nodes", "POST", { title: "Malformed target" }));
    const { node } = await created.json();

    const res = await patchNode(jsonReq(`/api/nodes/${node.id}`, "PATCH", { dueDate: "not-a-date" }), {
      params: Promise.resolve({ id: node.id }),
    });
    expect(res.status).toBe(400);
  });

  it("rejects a PATCH with an icon key outside the curated set", async () => {
    asSession(userId, "a@b.com");
    const created = await createNode(jsonReq("/api/nodes", "POST", { title: "Icon target" }));
    const { node } = await created.json();

    const res = await patchNode(jsonReq(`/api/nodes/${node.id}`, "PATCH", { icon: "not-a-real-icon" }), {
      params: Promise.resolve({ id: node.id }),
    });
    expect(res.status).toBe(400);
  });

  it("supports un-completing a node and updating its dueDate", async () => {
    asSession(userId, "a@b.com");
    const created = await createNode(jsonReq("/api/nodes", "POST", { title: "Toggle me" }));
    const { node } = await created.json();

    await patchNode(jsonReq(`/api/nodes/${node.id}`, "PATCH", { completed: true }), {
      params: Promise.resolve({ id: node.id }),
    });

    const due = new Date("2027-06-01T00:00:00.000Z").toISOString();
    const res = await patchNode(jsonReq(`/api/nodes/${node.id}`, "PATCH", { completed: false, dueDate: due }), {
      params: Promise.resolve({ id: node.id }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.node.completedAt).toBeNull();
    expect(body.node.dueDate).toBe(due);
  });
});

describe("POST/DELETE /api/nodes/[id]/prerequisites", () => {
  it("rejects a node requiring itself", async () => {
    asSession(userId, "a@b.com");
    const created = await createNode(jsonReq("/api/nodes", "POST", { title: "SelfRef" }));
    const { node } = await created.json();

    const res = await addPrereq(jsonReq(`/api/nodes/${node.id}/prerequisites`, "POST", { prerequisiteId: node.id }), {
      params: Promise.resolve({ id: node.id }),
    });
    expect(res.status).toBe(400);
  });

  it("rejects a link that would create a cycle", async () => {
    asSession(userId, "a@b.com");
    const aRes = await createNode(jsonReq("/api/nodes", "POST", { title: "CycleA" }));
    const bRes = await createNode(jsonReq("/api/nodes", "POST", { title: "CycleB" }));
    const { node: a } = await aRes.json();
    const { node: b } = await bRes.json();

    await addPrereq(jsonReq(`/api/nodes/${b.id}/prerequisites`, "POST", { prerequisiteId: a.id }), {
      params: Promise.resolve({ id: b.id }),
    });

    const cycleRes = await addPrereq(jsonReq(`/api/nodes/${a.id}/prerequisites`, "POST", { prerequisiteId: b.id }), {
      params: Promise.resolve({ id: a.id }),
    });
    expect(cycleRes.status).toBe(400);
  });

  it("401s adding/removing a prerequisite with no session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    const postRes = await addPrereq(jsonReq("/api/nodes/a/prerequisites", "POST", { prerequisiteId: "b" }), {
      params: Promise.resolve({ id: "a" }),
    });
    expect(postRes.status).toBe(401);

    const delRes = await removePrereq(jsonReq("/api/nodes/a/prerequisites", "DELETE", { prerequisiteId: "b" }), {
      params: Promise.resolve({ id: "a" }),
    });
    expect(delRes.status).toBe(401);
  });

  it("rejects a malformed prerequisite body on both POST and DELETE", async () => {
    asSession(userId, "a@b.com");
    const postRes = await addPrereq(jsonReq("/api/nodes/a/prerequisites", "POST", {}), {
      params: Promise.resolve({ id: "a" }),
    });
    expect(postRes.status).toBe(400);

    const delRes = await removePrereq(jsonReq("/api/nodes/a/prerequisites", "DELETE", {}), {
      params: Promise.resolve({ id: "a" }),
    });
    expect(delRes.status).toBe(400);
  });

  it("404s when the node itself (not just the prerequisite) is owned by someone else", async () => {
    asSession(otherUserId, "o@b.com");
    const otherCreated = await createNode(jsonReq("/api/nodes", "POST", { title: "OtherNodeOwned" }));
    const { node: otherNode } = await otherCreated.json();

    asSession(userId, "a@b.com");
    const mine = await createNode(jsonReq("/api/nodes", "POST", { title: "MyPrereqCandidate" }));
    const { node: myNode } = await mine.json();

    const res = await addPrereq(
      jsonReq(`/api/nodes/${otherNode.id}/prerequisites`, "POST", { prerequisiteId: myNode.id }),
      { params: Promise.resolve({ id: otherNode.id }) }
    );
    expect(res.status).toBe(404);
  });

  it("404s removing a prerequisite where the node is owned by someone else", async () => {
    asSession(otherUserId, "o@b.com");
    const otherCreated = await createNode(jsonReq("/api/nodes", "POST", { title: "OtherDelTarget" }));
    const { node: otherNode } = await otherCreated.json();

    asSession(userId, "a@b.com");
    const mine = await createNode(jsonReq("/api/nodes", "POST", { title: "MyDelPrereq" }));
    const { node: myNode } = await mine.json();

    const res = await removePrereq(
      jsonReq(`/api/nodes/${otherNode.id}/prerequisites`, "DELETE", { prerequisiteId: myNode.id }),
      { params: Promise.resolve({ id: otherNode.id }) }
    );
    expect(res.status).toBe(404);
  });

  it("404s linking against a node owned by another user", async () => {
    asSession(otherUserId, "o@b.com");
    const otherCreated = await createNode(jsonReq("/api/nodes", "POST", { title: "OtherOwned" }));
    const { node: otherNode } = await otherCreated.json();

    asSession(userId, "a@b.com");
    const mine = await createNode(jsonReq("/api/nodes", "POST", { title: "MineOwned" }));
    const { node: myNode } = await mine.json();

    const res = await addPrereq(
      jsonReq(`/api/nodes/${myNode.id}/prerequisites`, "POST", { prerequisiteId: otherNode.id }),
      { params: Promise.resolve({ id: myNode.id }) }
    );
    expect(res.status).toBe(404);
  });

  it("removes an existing prerequisite edge", async () => {
    asSession(userId, "a@b.com");
    const aRes = await createNode(jsonReq("/api/nodes", "POST", { title: "RemA" }));
    const bRes = await createNode(jsonReq("/api/nodes", "POST", { title: "RemB" }));
    const { node: a } = await aRes.json();
    const { node: b } = await bRes.json();

    await addPrereq(jsonReq(`/api/nodes/${b.id}/prerequisites`, "POST", { prerequisiteId: a.id }), {
      params: Promise.resolve({ id: b.id }),
    });

    const delRes = await removePrereq(
      jsonReq(`/api/nodes/${b.id}/prerequisites`, "DELETE", { prerequisiteId: a.id }),
      { params: Promise.resolve({ id: b.id }) }
    );
    expect(delRes.status).toBe(200);

    const stillLocked = await patchNode(jsonReq(`/api/nodes/${b.id}`, "PATCH", { completed: true }), {
      params: Promise.resolve({ id: b.id }),
    });
    // prerequisite removed, so b should now be completable without a
    expect(stillLocked.status).toBe(200);
  });
});
