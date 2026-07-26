import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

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

  return NextResponse.json({ tab, nodes, edges });
}
