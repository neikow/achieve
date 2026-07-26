import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { wouldCreateCycle } from "@/lib/graph";

const schema = z.object({ prerequisiteId: z.string().min(1) });

async function assertOwnedPair(userId: string, nodeId: string, prerequisiteId: string) {
  const [node, prerequisite] = await Promise.all([
    db.node.findUnique({ where: { id: nodeId } }),
    db.node.findUnique({ where: { id: prerequisiteId } }),
  ]);
  if (!node || node.userId !== userId) return "Node not found";
  if (!prerequisite || prerequisite.userId !== userId) return "Prerequisite node not found";
  return null;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "prerequisiteId required" }, { status: 400 });
  const { prerequisiteId } = parsed.data;

  const ownershipError = await assertOwnedPair(session.userId, id, prerequisiteId);
  if (ownershipError) return NextResponse.json({ error: ownershipError }, { status: 404 });

  if (id === prerequisiteId) {
    return NextResponse.json({ error: "A node cannot require itself" }, { status: 400 });
  }

  if (await wouldCreateCycle(session.userId, id, prerequisiteId)) {
    return NextResponse.json({ error: "That would create a cycle" }, { status: 400 });
  }

  const edge = await db.prerequisite.upsert({
    where: { nodeId_prerequisiteId: { nodeId: id, prerequisiteId } },
    update: {},
    create: { nodeId: id, prerequisiteId },
  });

  return NextResponse.json({ edge }, { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "prerequisiteId required" }, { status: 400 });
  const { prerequisiteId } = parsed.data;

  const ownershipError = await assertOwnedPair(session.userId, id, prerequisiteId);
  if (ownershipError) return NextResponse.json({ error: ownershipError }, { status: 404 });

  await db.prerequisite.deleteMany({ where: { nodeId: id, prerequisiteId } });
  return NextResponse.json({ ok: true });
}
