import { describe, it, expect, beforeAll } from "vitest";
import { db } from "@/lib/db";
import { wouldCreateCycle, areAllPrerequisitesComplete, recomputeTabCompletion } from "@/lib/graph";

function uniqueEmail(tag: string) {
  return `graph-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}@test.dev`;
}

async function makeUser(tag: string) {
  return db.user.create({ data: { email: uniqueEmail(tag) } });
}

async function makeNode(userId: string, title: string) {
  return db.node.create({ data: { userId, title } });
}

describe("wouldCreateCycle", () => {
  let userId: string;

  beforeAll(async () => {
    const user = await makeUser("cycle");
    userId = user.id;
  });

  it("flags a self-dependency as a cycle", async () => {
    const a = await makeNode(userId, "A");
    await expect(wouldCreateCycle(userId, a.id, a.id)).resolves.toBe(true);
  });

  it("allows linking unrelated nodes", async () => {
    const a = await makeNode(userId, "A2");
    const b = await makeNode(userId, "B2");
    await expect(wouldCreateCycle(userId, a.id, b.id)).resolves.toBe(false);
  });

  it("detects a cycle through an existing prerequisite chain", async () => {
    const a = await makeNode(userId, "A3");
    const b = await makeNode(userId, "B3");
    const c = await makeNode(userId, "C3");

    // c requires b, b requires a
    await db.prerequisite.create({ data: { nodeId: c.id, prerequisiteId: b.id } });
    await db.prerequisite.create({ data: { nodeId: b.id, prerequisiteId: a.id } });

    // adding "a requires c" would close the loop a -> c -> b -> a
    await expect(wouldCreateCycle(userId, a.id, c.id)).resolves.toBe(true);
    // but linking an unrelated node in is still fine
    const d = await makeNode(userId, "D3");
    await expect(wouldCreateCycle(userId, d.id, a.id)).resolves.toBe(false);
  });

  it("only considers edges belonging to the given user", async () => {
    const otherUser = await makeUser("other");
    const a = await makeNode(userId, "Ashared");
    const bOther = await makeNode(otherUser.id, "Bother");
    // no cross-user edges exist, so this must never be a cycle
    await expect(wouldCreateCycle(userId, a.id, bOther.id)).resolves.toBe(false);
  });

  it("handles a diamond dependency without infinite looping on revisits", async () => {
    // D requires both B and C, and both B and C require A — A is reachable twice from D,
    // exercising the revisit/visited-node branch of the traversal.
    const a = await makeNode(userId, "DiamondA");
    const b = await makeNode(userId, "DiamondB");
    const c = await makeNode(userId, "DiamondC");
    const d = await makeNode(userId, "DiamondD");
    const unrelated = await makeNode(userId, "DiamondUnrelated");

    await db.prerequisite.create({ data: { nodeId: b.id, prerequisiteId: a.id } });
    await db.prerequisite.create({ data: { nodeId: c.id, prerequisiteId: a.id } });
    await db.prerequisite.create({ data: { nodeId: d.id, prerequisiteId: b.id } });
    await db.prerequisite.create({ data: { nodeId: d.id, prerequisiteId: c.id } });

    // `unrelated` is not reachable from d, so the full diamond (revisiting `a` twice) is walked.
    await expect(wouldCreateCycle(userId, unrelated.id, d.id)).resolves.toBe(false);
    // and a genuine cycle through the diamond is still caught
    await expect(wouldCreateCycle(userId, a.id, d.id)).resolves.toBe(true);
  });
});

describe("areAllPrerequisitesComplete", () => {
  let userId: string;

  beforeAll(async () => {
    const user = await makeUser("prereq");
    userId = user.id;
  });

  it("is true for a node with no prerequisites", async () => {
    const solo = await makeNode(userId, "Solo");
    await expect(areAllPrerequisitesComplete(solo.id)).resolves.toBe(true);
  });

  it("is false while a prerequisite is incomplete, true once completed", async () => {
    const prereq = await makeNode(userId, "Prereq");
    const dependent = await makeNode(userId, "Dependent");
    await db.prerequisite.create({ data: { nodeId: dependent.id, prerequisiteId: prereq.id } });

    await expect(areAllPrerequisitesComplete(dependent.id)).resolves.toBe(false);

    await db.node.update({ where: { id: prereq.id }, data: { completedAt: new Date() } });
    await expect(areAllPrerequisitesComplete(dependent.id)).resolves.toBe(true);
  });

  it("requires every prerequisite to be complete, not just one", async () => {
    const p1 = await makeNode(userId, "P1");
    const p2 = await makeNode(userId, "P2");
    const dependent = await makeNode(userId, "DependentMulti");
    await db.prerequisite.create({ data: { nodeId: dependent.id, prerequisiteId: p1.id } });
    await db.prerequisite.create({ data: { nodeId: dependent.id, prerequisiteId: p2.id } });

    await db.node.update({ where: { id: p1.id }, data: { completedAt: new Date() } });
    await expect(areAllPrerequisitesComplete(dependent.id)).resolves.toBe(false);

    await db.node.update({ where: { id: p2.id }, data: { completedAt: new Date() } });
    await expect(areAllPrerequisitesComplete(dependent.id)).resolves.toBe(true);
  });
});

describe("recomputeTabCompletion", () => {
  let userId: string;

  beforeAll(async () => {
    const user = await makeUser("tabcomp");
    userId = user.id;
  });

  it("is a no-op for a tab id that doesn't exist", async () => {
    await expect(recomputeTabCompletion("nonexistent-tab-id")).resolves.toBeUndefined();
  });

  it("leaves completedAt untouched when the tab has zero members", async () => {
    const nestedNode = await makeNode(userId, "EmptyTabNested");
    const tab = await db.tab.create({ data: { userId, name: "Empty", nestedNodeId: nestedNode.id } });

    await recomputeTabCompletion(tab.id);

    const after = await db.node.findUnique({ where: { id: nestedNode.id } });
    expect(after?.completedAt).toBeNull();
  });
});
