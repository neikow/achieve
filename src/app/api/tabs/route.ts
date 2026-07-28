import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { isSelectionGroupable } from "@/lib/groupSelection";
import { recomputeTabCompletion } from "@/lib/graph";
import { withParsedTags } from "@/lib/tags";

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  // Empty means "start a new, empty tab" (no pre-selected nodes to group). Anything else
  // must be at least 2 — grouping a lone node into its own tab is a pointless no-op.
  nodeIds: z.array(z.string().min(1)).max(200).default([]),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tabs = await db.tab.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: "asc" },
    include: {
      nestedNode: { select: { id: true, completedAt: true } },
      _count: { select: { members: true } },
    },
  });

  return NextResponse.json({
    tabs: tabs.map((t) => ({
      id: t.id,
      name: t.name,
      pinned: t.pinned,
      nestedNodeId: t.nestedNodeId,
      completedAt: t.nestedNode.completedAt,
      memberCount: t._count.members,
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { name, nodeIds } = parsed.data;
  const uniqueIds = Array.from(new Set(nodeIds));

  if (uniqueIds.length === 1) {
    return NextResponse.json({ error: "Select at least 2 nodes to group, or none to start an empty tab" }, { status: 400 });
  }

  const nodes = await db.node.findMany({ where: { id: { in: uniqueIds } } });
  if (nodes.length !== uniqueIds.length || nodes.some((n) => n.userId !== session.userId)) {
    return NextResponse.json({ error: "One or more nodes not found" }, { status: 404 });
  }
  if (nodes.some((n) => n.memberOfTabId !== null)) {
    return NextResponse.json({ error: "A node is already part of another tab" }, { status: 400 });
  }

  if (uniqueIds.length > 0) {
    const edges = await db.prerequisite.findMany({
      where: { nodeId: { in: uniqueIds }, prerequisiteId: { in: uniqueIds } },
      select: { nodeId: true, prerequisiteId: true },
    });
    if (!isSelectionGroupable(uniqueIds, edges)) {
      return NextResponse.json({ error: "Selection must be a single connected group with no gaps" }, { status: 400 });
    }
  }

  const posX = nodes.length > 0 ? nodes.reduce((sum, n) => sum + n.posX, 0) / nodes.length : 0;
  const posY = nodes.length > 0 ? nodes.reduce((sum, n) => sum + n.posY, 0) / nodes.length : 0;

  const tab = await db.$transaction(async (tx) => {
    const nestedNode = await tx.node.create({
      data: { userId: session.userId, title: name, posX, posY },
    });
    const created = await tx.tab.create({
      data: { userId: session.userId, name, nestedNodeId: nestedNode.id },
    });
    await tx.node.updateMany({
      where: { id: { in: uniqueIds } },
      data: { memberOfTabId: created.id },
    });
    return created;
  });

  await recomputeTabCompletion(tab.id);
  const nestedNode = await db.node.findUnique({ where: { id: tab.nestedNodeId } });

  return NextResponse.json({ tab, nestedNode: nestedNode ? withParsedTags(nestedNode) : null }, { status: 201 });
}
