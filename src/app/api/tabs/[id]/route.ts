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

/** Ungroup: dissolve the tab, members return to the main graph untouched. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await getOwnedTab(session.userId, id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await db.$transaction(async (tx) => {
    await tx.node.updateMany({ where: { memberOfTabId: id }, data: { memberOfTabId: null } });
    // Deleting the nested placeholder cascades to delete the Tab row too (Tab.nestedNodeId
    // has onDelete: Cascade) — deleting the Tab directly would leave the placeholder orphaned.
    await tx.node.delete({ where: { id: existing.nestedNodeId } });
  });

  return NextResponse.json({ ok: true });
}
