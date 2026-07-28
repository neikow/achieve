import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  pinned: z.boolean().optional(),
});

async function getOwnedTab(userId: string, id: string) {
  const tab = await db.tab.findUnique({ where: { id } });
  if (!tab || tab.userId !== userId) return null;
  return tab;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await getOwnedTab(session.userId, id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const tab = await db.tab.update({ where: { id }, data: parsed.data });
  if (parsed.data.name !== undefined) {
    await db.node.update({ where: { id: tab.nestedNodeId }, data: { title: parsed.data.name } });
  }

  return NextResponse.json({ tab });
}

/**
 * DELETE /api/tabs/[id] — two modes, chosen by ?mode=:
 *
 * "ungroup" (default): dissolve the tab, members return to the main graph. Any real edge
 * that was anchored on the placeholder (created by connecting to/from the tab node while
 * grouped) gets rewired onto the members at that boundary of the internal subgraph, rather
 * than being lost when the placeholder is deleted:
 *  - edges INTO the tab (it requires an external node) move onto every internal root —
 *    a member with no internal prerequisite of its own, i.e. an entry point.
 *  - edges OUT of the tab (an external node requires it) move onto every internal leaf —
 *    a member nothing else inside the tab depends on, i.e. a finishing point.
 * Fanning out across every root/leaf preserves one-to-one, many-to-one, and many-to-many
 * shapes on both sides.
 *
 * "delete": permanently deletes the tab AND every member node inside it (cascading away
 * their edges too). No rewiring — there's nothing left on either end to rewire onto.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await getOwnedTab(session.userId, id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const mode = req.nextUrl.searchParams.get("mode") === "delete" ? "delete" : "ungroup";

  await db.$transaction(async (tx) => {
    if (mode === "delete") {
      // Cascades away each member's own Prerequisite rows (both sides of the relation are
      // onDelete: Cascade); deleting the placeholder below cascades the Tab row and its
      // boundary edges the same way.
      await tx.node.deleteMany({ where: { memberOfTabId: id } });
      await tx.node.delete({ where: { id: existing.nestedNodeId } });
      return;
    }

    const members = await tx.node.findMany({ where: { memberOfTabId: id }, select: { id: true } });
    const memberIds = members.map((m) => m.id);

    const internalEdges = await tx.prerequisite.findMany({
      where: { nodeId: { in: memberIds }, prerequisiteId: { in: memberIds } },
      select: { nodeId: true, prerequisiteId: true },
    });
    const hasInternalPrereq = new Set(internalEdges.map((e) => e.nodeId));
    const hasInternalDependent = new Set(internalEdges.map((e) => e.prerequisiteId));
    const roots = memberIds.filter((mid) => !hasInternalPrereq.has(mid));
    const leaves = memberIds.filter((mid) => !hasInternalDependent.has(mid));

    const boundaryEdges = await tx.prerequisite.findMany({
      where: { OR: [{ nodeId: existing.nestedNodeId }, { prerequisiteId: existing.nestedNodeId }] },
      select: { nodeId: true, prerequisiteId: true },
    });

    const rewired = new Map<string, { nodeId: string; prerequisiteId: string }>();
    for (const edge of boundaryEdges) {
      if (edge.nodeId === existing.nestedNodeId) {
        for (const root of roots) rewired.set(`${root}:${edge.prerequisiteId}`, { nodeId: root, prerequisiteId: edge.prerequisiteId });
      } else {
        for (const leaf of leaves) rewired.set(`${edge.nodeId}:${leaf}`, { nodeId: edge.nodeId, prerequisiteId: leaf });
      }
    }

    if (rewired.size > 0) {
      await tx.prerequisite.createMany({ data: Array.from(rewired.values()) });
    }

    await tx.node.updateMany({ where: { memberOfTabId: id }, data: { memberOfTabId: null } });
    // Deleting the nested placeholder cascades to delete the Tab row too (Tab.nestedNodeId
    // has onDelete: Cascade) — deleting the Tab directly would leave the placeholder orphaned.
    // It also cascades away the boundary edges above, which is fine — they're already rewired.
    await tx.node.delete({ where: { id: existing.nestedNodeId } });
  });

  return NextResponse.json({ ok: true });
}
