import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { withParsedTags } from "@/lib/tags";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const tab = await db.tab.findUnique({ where: { id } });
  if (!tab || tab.userId !== session.userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const [nodes, edges] = await Promise.all([
    db.node.findMany({ where: { memberOfTabId: id }, orderBy: { createdAt: "asc" } }),
    db.prerequisite.findMany({
      where: { node: { memberOfTabId: id }, prerequisite: { memberOfTabId: id } },
      select: { id: true, nodeId: true, prerequisiteId: true },
    }),
  ]);

  // One-hop ghosts: real edges that cross the tab boundary, plus the external node on
  // the other end of each — shown read-only so members' outside context stays visible
  // without leaving the tab. These are genuine Prerequisite rows against real node ids
  // (the placeholder-substitution main graph does only applies to the main graph view).
  const memberIds = nodes.map((n) => n.id);
  const boundaryEdges =
    memberIds.length === 0
      ? []
      : await db.prerequisite.findMany({
          where: {
            OR: [
              { nodeId: { in: memberIds }, prerequisiteId: { notIn: memberIds } },
              { prerequisiteId: { in: memberIds }, nodeId: { notIn: memberIds } },
            ],
          },
          select: { id: true, nodeId: true, prerequisiteId: true },
        });

  const memberIdSet = new Set(memberIds);
  const ghostNodeIds = new Set<string>();
  for (const edge of boundaryEdges) {
    if (!memberIdSet.has(edge.nodeId)) ghostNodeIds.add(edge.nodeId);
    if (!memberIdSet.has(edge.prerequisiteId)) ghostNodeIds.add(edge.prerequisiteId);
  }

  const ghostNodes =
    ghostNodeIds.size === 0 ? [] : await db.node.findMany({ where: { id: { in: Array.from(ghostNodeIds) } } });

  return NextResponse.json({
    tab,
    nodes: nodes.map(withParsedTags),
    edges,
    ghostNodes: ghostNodes.map(withParsedTags),
    ghostEdges: boundaryEdges,
  });
}
