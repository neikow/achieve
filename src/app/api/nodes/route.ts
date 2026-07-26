import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { NODE_ICON_KEYS } from "@/app/tree/nodeIcons";

const createSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(50000).optional().default(""),
  category: z.string().max(100).optional().default(""),
  dueDate: z.string().datetime().nullish(),
  icon: z
    .string()
    .refine((v) => v === "" || NODE_ICON_KEYS.includes(v), "Invalid icon")
    .optional()
    .default(""),
  posX: z.number().optional().default(0),
  posY: z.number().optional().default(0),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [nodes, edges] = await Promise.all([
    db.node.findMany({ where: { userId: session.userId }, orderBy: { createdAt: "asc" } }),
    db.prerequisite.findMany({
      where: { node: { userId: session.userId } },
      select: { id: true, nodeId: true, prerequisiteId: true },
    }),
  ]);

  return NextResponse.json({ nodes, edges });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { dueDate, id, ...rest } = parsed.data;

  const node = await db.node.create({
    data: {
      ...rest,
      ...(id ? { id } : {}),
      userId: session.userId,
      dueDate: dueDate ? new Date(dueDate) : null,
    },
  });

  return NextResponse.json({ node }, { status: 201 });
}
