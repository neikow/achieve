import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { NODE_ICON_KEYS } from "@/app/tree/nodeIcons";
import { serializeTags, withParsedTags } from "@/lib/tags";

const createSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  title: z.string().trim().max(200),
  notes: z.string().max(50000).optional().default(""),
  category: z.string().max(100).optional().default(""),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  dueDate: z.string().datetime().nullish(),
  icon: z
    .string()
    .refine((v) => v === "" || NODE_ICON_KEYS.includes(v), "Invalid icon")
    .optional()
    .default(""),
  posX: z.number().optional().default(0),
  posY: z.number().optional().default(0),
  tabId: z.string().min(1).max(64).optional(),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [nodes, rawEdges, tabs] = await Promise.all([
    db.node.findMany({
      where: { userId: session.userId, memberOfTabId: null },
      orderBy: { createdAt: "asc" },
    }),
    db.prerequisite.findMany({
      where: { node: { userId: session.userId } },
      select: {
        id: true,
        nodeId: true,
        prerequisiteId: true,
        node: { select: { memberOfTabId: true } },
        prerequisite: { select: { memberOfTabId: true } },
      },
    }),
    db.tab.findMany({ where: { userId: session.userId }, select: { id: true, nestedNodeId: true } }),
  ]);

  // Main-graph edges are derived: internal-to-a-tab edges are hidden (only
  // shown inside that tab's own view), and any edge crossing a tab boundary
  // is shown as connecting to/from the tab's nested-node placeholder instead
  // of the real member — the real Prerequisite rows are never rewritten.
  const nestedNodeByTabId = new Map(tabs.map((t) => [t.id, t.nestedNodeId]));
  const seen = new Set<string>();
  const edges: { id: string; nodeId: string; prerequisiteId: string }[] = [];

  for (const edge of rawEdges) {
    const nodeTabId = edge.node.memberOfTabId;
    const prerequisiteTabId = edge.prerequisite.memberOfTabId;
    if (nodeTabId && nodeTabId === prerequisiteTabId) continue;

    const nodeId = nodeTabId ? nestedNodeByTabId.get(nodeTabId)! : edge.nodeId;
    const prerequisiteId = prerequisiteTabId ? nestedNodeByTabId.get(prerequisiteTabId)! : edge.prerequisiteId;
    const key = `${nodeId}:${prerequisiteId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ id: edge.id, nodeId, prerequisiteId });
  }

  return NextResponse.json({ nodes: nodes.map(withParsedTags), edges });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { dueDate, id, tabId, tags, ...rest } = parsed.data;

  if (tabId) {
    const tab = await db.tab.findUnique({ where: { id: tabId } });
    if (!tab || tab.userId !== session.userId) {
      return NextResponse.json({ error: "Tab not found" }, { status: 404 });
    }
  }

  const node = await db.node.create({
    data: {
      ...rest,
      ...(id ? { id } : {}),
      userId: session.userId,
      tags: serializeTags(tags),
      dueDate: dueDate ? new Date(dueDate) : null,
      ...(tabId ? { memberOfTabId: tabId } : {}),
    },
  });

  return NextResponse.json({ node: withParsedTags(node) }, { status: 201 });
}
