import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { areAllPrerequisitesComplete, recomputeTabCompletion } from "@/lib/graph";
import { NODE_ICON_KEYS } from "@/app/tree/nodeIcons";
import { serializeTags, withParsedTags } from "@/lib/tags";

const updateSchema = z.object({
  title: z.string().trim().max(200).optional(),
  notes: z.string().max(50000).optional(),
  category: z.string().max(100).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  dueDate: z.string().datetime().nullish(),
  icon: z.string().refine((v) => v === "" || NODE_ICON_KEYS.includes(v), "Invalid icon").optional(),
  posX: z.number().optional(),
  posY: z.number().optional(),
  completed: z.boolean().optional(),
});

async function getOwnedNode(userId: string, id: string) {
  const node = await db.node.findUnique({ where: { id } });
  if (!node || node.userId !== userId) return null;
  return node;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await getOwnedNode(session.userId, id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { dueDate, completed, tags, ...rest } = parsed.data;

  if (completed === true && existing.completedAt === null) {
    const unlocked = await areAllPrerequisitesComplete(id);
    if (!unlocked) {
      return NextResponse.json({ error: "Complete prerequisites first" }, { status: 400 });
    }
  }

  const node = await db.node.update({
    where: { id },
    data: {
      ...rest,
      ...(tags !== undefined ? { tags: serializeTags(tags) } : {}),
      ...(dueDate !== undefined ? { dueDate: dueDate ? new Date(dueDate) : null } : {}),
      ...(completed === true ? { completedAt: new Date() } : {}),
      ...(completed === false ? { completedAt: null } : {}),
    },
  });

  if (completed !== undefined && existing.memberOfTabId) {
    await recomputeTabCompletion(existing.memberOfTabId);
  }

  return NextResponse.json({ node: withParsedTags(node) });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const existing = await getOwnedNode(session.userId, id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await db.node.delete({ where: { id } });

  if (existing.memberOfTabId) {
    await recomputeTabCompletion(existing.memberOfTabId);
  }

  return NextResponse.json({ ok: true });
}
