export type NodeStatus = "locked" | "available" | "completed";

export type ApiNode = {
  id: string;
  userId: string;
  title: string;
  notes: string;
  category: string;
  tags: string[];
  dueDate: string | null;
  icon: string;
  posX: number;
  posY: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApiEdge = {
  id: string;
  nodeId: string;
  prerequisiteId: string;
};

export type ApiTab = {
  id: string;
  name: string;
  pinned: boolean;
  nestedNodeId: string;
  completedAt: string | null;
  memberCount: number;
};
