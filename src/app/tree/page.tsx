"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type Connection,
  type Edge,
  type Node as FlowNode,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useRouter } from "next/navigation";
import { Plus, Undo2, Redo2, LayoutGrid, Settings, LogOut, AlertTriangle, Copy, Trash2, Check } from "lucide-react";
import NodeCard, { type NodeCardData } from "@/components/NodeCard";
import NodePanel from "@/components/NodePanel";
import Button from "@/components/ui/Button";
import IconButton from "@/components/ui/IconButton";
import Menu, { type MenuItem } from "@/components/ui/Menu";
import type { ApiNode, ApiEdge, NodeStatus } from "./types";
import {
  createNodeCommand,
  deleteNodeCommand,
  duplicateNodeCommand,
  updateNodeCommand,
  batchUpdateNodesCommand,
  addEdgeCommand,
  removeEdgeCommand,
  combineCommands,
  buildFieldPatchDiff,
  type TreeState,
  type CommandDeps,
  type NodeFieldPatch,
} from "./commands";
import { useTreeHistory } from "./useTreeHistory";
import { computeLayout, NODE_WIDTH, NODE_HEIGHT } from "./dagreLayout";
import { useCompletionSound } from "./useCompletionSound";

const nodeTypes = { achievement: NodeCard };
const LINKED_NODE_OFFSET_Y = 160;

type ContextMenuState = { x: number; y: number; nodeId?: string; flowPos?: { x: number; y: number } };

function computeStatus(node: ApiNode, edges: ApiEdge[], byId: Map<string, ApiNode>): NodeStatus {
  if (node.completedAt) return "completed";
  const prereqIds = edges.filter((e) => e.nodeId === node.id).map((e) => e.prerequisiteId);
  const allDone = prereqIds.every((id) => byId.get(id)?.completedAt);
  return allDone ? "available" : "locked";
}

function blankNode(id: string): ApiNode {
  const now = new Date().toISOString();
  return {
    id,
    userId: "",
    title: "New node",
    notes: "",
    category: "",
    points: 0,
    dueDate: null,
    icon: "",
    posX: 0,
    posY: 0,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

export default function TreePage() {
  const router = useRouter();
  const [state, setState] = useState<TreeState>({ nodes: [], edges: [] });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [settingsMenuPos, setSettingsMenuPos] = useState<{ x: number; y: number } | null>(null);
  const rfInstance = useRef<ReactFlowInstance<FlowNode<NodeCardData>, Edge> | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const history = useTreeHistory();
  const playCompleteSound = useCompletionSound();

  const deps: CommandDeps = useMemo(() => ({ setState, onError: setErrorMsg }), []);

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/nodes");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      setState({ nodes: data.nodes, edges: data.edges });
      setLoading(false);
    })();
  }, [router]);

  useEffect(() => {
    if (!errorMsg) return;
    const timer = setTimeout(() => setErrorMsg(null), 5000);
    return () => clearTimeout(timer);
  }, [errorMsg]);

  const byId = useMemo(() => new Map(state.nodes.map((n) => [n.id, n])), [state.nodes]);

  const existingCategories = useMemo(
    () => Array.from(new Set(state.nodes.map((n) => n.category).filter(Boolean))).sort(),
    [state.nodes]
  );

  function handlePanelCommit(id: string, patch: NodeFieldPatch) {
    const current = byId.get(id);
    if (!current) return;
    const { prev, next } = buildFieldPatchDiff(current, patch);
    if (Object.keys(next).length === 0) return;
    history.run(updateNodeCommand(deps, id, prev, next));
  }

  function toggleComplete(id: string) {
    const node = byId.get(id);
    if (!node) return;
    const status = computeStatus(node, state.edges, byId);
    const next = node.completedAt === null;
    if (next && status === "locked") return;
    handlePanelCommit(id, { completed: next });
    if (next) playCompleteSound();
  }

  function renameNode(id: string, title: string) {
    handlePanelCommit(id, { title });
  }

  function buildAutoArrangeCommand(nodes: ApiNode[], edges: ApiEdge[]) {
    const nodesById = new Map(nodes.map((n) => [n.id, n]));
    const positions = computeLayout(nodes, edges);
    const updates = positions
      .map((p) => {
        const node = nodesById.get(p.id)!;
        return { id: p.id, prev: { posX: node.posX, posY: node.posY }, next: { posX: p.x, posY: p.y } };
      })
      .filter((u) => u.prev.posX !== u.next.posX || u.prev.posY !== u.next.posY);
    return updates.length > 0 ? batchUpdateNodesCommand(deps, updates) : null;
  }

  function addLinkedNode(source: ApiNode, direction: "above" | "below") {
    const newNode = {
      ...blankNode(crypto.randomUUID()),
      userId: source.userId,
      posX: source.posX,
      posY: source.posY + (direction === "above" ? -LINKED_NODE_OFFSET_Y : LINKED_NODE_OFFSET_Y),
    };
    const createCmd = createNodeCommand(deps, newNode);
    const edgeCmd =
      direction === "above"
        ? addEdgeCommand(deps, source.id, newNode.id)
        : addEdgeCommand(deps, newNode.id, source.id);

    // Re-flow the whole tree as part of this same step so the new node's neighbors tidy up
    // around it too — and so undo reverts everyone's position along with the node/link.
    const nextNodes = [...state.nodes, newNode];
    const newEdge: ApiEdge =
      direction === "above"
        ? { id: `${source.id}:${newNode.id}`, nodeId: source.id, prerequisiteId: newNode.id }
        : { id: `${newNode.id}:${source.id}`, nodeId: newNode.id, prerequisiteId: source.id };
    const nextEdges = [...state.edges, newEdge];
    const layoutCmd = buildAutoArrangeCommand(nextNodes, nextEdges);

    history.run(combineCommands([createCmd, edgeCmd, ...(layoutCmd ? [layoutCmd] : [])]));
    setSelectedId(newNode.id);

    const finalPos = computeLayout(nextNodes, nextEdges).find((p) => p.id === newNode.id);
    const center = finalPos ?? { x: newNode.posX, y: newNode.posY };
    rfInstance.current?.setCenter(center.x + NODE_WIDTH / 2, center.y + NODE_HEIGHT / 2, {
      zoom: rfInstance.current.getZoom(),
      duration: 400,
    });
  }

  const flowNodes: FlowNode<NodeCardData>[] = useMemo(
    () =>
      state.nodes.map((n) => ({
        id: n.id,
        type: "achievement",
        position: { x: n.posX, y: n.posY },
        selected: n.id === selectedId,
        data: {
          title: n.title,
          category: n.category,
          points: n.points,
          icon: n.icon,
          status: computeStatus(n, state.edges, byId),
          onAddAbove: () => addLinkedNode(n, "above"),
          onAddBelow: () => addLinkedNode(n, "below"),
          onToggleComplete: () => toggleComplete(n.id),
          onRenameCommit: (title: string) => renameNode(n.id, title),
        },
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.nodes, state.edges, byId, selectedId]
  );

  const flowEdges: Edge[] = useMemo(
    () =>
      state.edges.map((e) => ({
        id: e.id,
        source: e.prerequisiteId,
        target: e.nodeId,
        animated: !byId.get(e.prerequisiteId)?.completedAt,
        style: { stroke: byId.get(e.prerequisiteId)?.completedAt ? "oklch(58% 0.1 148)" : "oklch(39% 0.011 75)" },
      })),
    [state.edges, byId]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(flowNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(flowEdges);

  useEffect(() => setNodes(flowNodes), [flowNodes, setNodes]);
  useEffect(() => setEdges(flowEdges), [flowEdges, setEdges]);

  function onNodeDragStop(_event: unknown, node: FlowNode) {
    const current = byId.get(node.id);
    if (!current) return;
    const { prev, next } = buildFieldPatchDiff(current, { posX: node.position.x, posY: node.position.y });
    if (Object.keys(next).length === 0) return;
    history.run(updateNodeCommand(deps, node.id, prev, next));
  }

  function onConnect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    history.run(addEdgeCommand(deps, connection.target, connection.source));
  }

  function onEdgesDelete(deleted: Edge[]) {
    if (deleted.length === 0) return;
    const cmds = deleted.map((e) => removeEdgeCommand(deps, e.target, e.source));
    history.run(cmds.length === 1 ? cmds[0] : combineCommands(cmds));
  }

  // React Flow's default Backspace/Delete shortcut removes a selected node from its own
  // internal canvas state; without this, canonical state (and the server) never learns
  // about it and the next resync from state redraws the node as if nothing happened.
  function onNodesDelete(deleted: FlowNode[]) {
    const cmds = deleted
      .map((n) => byId.get(n.id))
      .filter((node): node is ApiNode => node !== undefined)
      .map((node) => {
        const incidentEdges = state.edges.filter((e) => e.nodeId === node.id || e.prerequisiteId === node.id);
        return deleteNodeCommand(deps, node, incidentEdges);
      });
    if (cmds.length === 0) return;
    history.run(cmds.length === 1 ? cmds[0] : combineCommands(cmds));
    setSelectedId((id) => (deleted.some((n) => n.id === id) ? null : id));
  }

  function createNodeAt(x: number, y: number) {
    const node = blankNode(crypto.randomUUID());
    node.posX = x;
    node.posY = y;
    history.run(createNodeCommand(deps, node));
  }

  function addNode() {
    if (rfInstance.current) {
      const center = rfInstance.current.screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });
      createNodeAt(center.x, center.y);
    } else {
      createNodeAt(100 + Math.random() * 300, 100 + Math.random() * 300);
    }
  }

  function onPaneDoubleClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    if (!target.classList.contains("react-flow__pane") || !rfInstance.current) return;
    const pos = rfInstance.current.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    createNodeAt(pos.x, pos.y);
  }

  function onNodeContextMenu(e: React.MouseEvent, node: FlowNode) {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, nodeId: node.id });
  }

  function onPaneContextMenu(e: React.MouseEvent | MouseEvent) {
    e.preventDefault();
    if (!rfInstance.current) return;
    const pos = rfInstance.current.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    setContextMenu({ x: e.clientX, y: e.clientY, flowPos: pos });
  }

  function duplicateNode(id: string) {
    const source = byId.get(id);
    if (!source) return;
    history.run(duplicateNodeCommand(deps, source));
  }

  function deleteNode(id: string) {
    const node = byId.get(id);
    if (!node) return;
    if (!confirm("Delete this node? (Ctrl/Cmd+Z to undo)")) return;
    const incidentEdges = state.edges.filter((e) => e.nodeId === id || e.prerequisiteId === id);
    history.run(deleteNodeCommand(deps, node, incidentEdges));
    setSelectedId(null);
  }

  function autoArrange() {
    const layoutCmd = buildAutoArrangeCommand(state.nodes, state.edges);
    if (layoutCmd) history.run(layoutCmd);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const nodeContextMenuItems: MenuItem[] = useMemo(() => {
    if (!contextMenu?.nodeId) return [];
    const node = byId.get(contextMenu.nodeId);
    if (!node) return [];
    const status = computeStatus(node, state.edges, byId);
    const completed = node.completedAt !== null;
    return [
      {
        label: completed ? "Mark incomplete" : "Mark complete",
        icon: Check,
        disabled: !completed && status === "locked",
        onClick: () => toggleComplete(node.id),
      },
      { label: "Duplicate", icon: Copy, onClick: () => duplicateNode(node.id) },
      { label: "Delete", icon: Trash2, variant: "danger", onClick: () => deleteNode(node.id) },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextMenu, byId, state.edges]);

  const canvasContextMenuItems: MenuItem[] = useMemo(() => {
    if (!contextMenu?.flowPos) return [];
    const { x, y } = contextMenu.flowPos;
    return [{ label: "Add node here", icon: Plus, onClick: () => createNodeAt(x, y) }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextMenu]);

  const selectedNode = selectedId ? byId.get(selectedId) ?? null : null;
  const selectedStatus = selectedNode ? computeStatus(selectedNode, state.edges, byId) : null;

  if (loading) {
    return <div className="flex h-screen items-center justify-center bg-surface text-ink-muted">Loading…</div>;
  }

  return (
    <div className="h-screen w-screen bg-surface" onDoubleClick={onPaneDoubleClick}>
      <div className="absolute inset-x-4 top-4 z-10 flex items-center justify-between">
        <div className="flex items-center gap-1 rounded-md border border-border bg-surface-raised p-1">
          <Button variant="primary" size="sm" onClick={addNode}>
            <Plus size={15} />
            Add node
          </Button>
          <div className="mx-1 h-5 w-px bg-border" aria-hidden />
          <Button variant="ghost" size="sm" onClick={history.undo} disabled={!history.canUndo} title="Undo (Ctrl/Cmd+Z)">
            <Undo2 size={15} />
            Undo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={history.redo}
            disabled={!history.canRedo}
            title="Redo (Ctrl/Cmd+Shift+Z)"
          >
            <Redo2 size={15} />
            Redo
          </Button>
          <div className="mx-1 h-5 w-px bg-border" aria-hidden />
          <Button variant="ghost" size="sm" onClick={autoArrange}>
            <LayoutGrid size={15} />
            Auto arrange
          </Button>
        </div>

        <IconButton
          ref={settingsButtonRef}
          label="Settings"
          onClick={() => {
            const rect = settingsButtonRef.current?.getBoundingClientRect();
            if (rect) setSettingsMenuPos({ x: rect.right, y: rect.bottom + 6 });
          }}
          className="h-8 w-8 border border-border bg-surface-raised text-ink-muted hover:bg-surface-overlay hover:text-ink"
        >
          <Settings size={15} />
        </IconButton>
      </div>

      {errorMsg && (
        <div className="absolute left-1/2 top-4 z-20 flex -translate-x-1/2 items-center gap-2 rounded-md border border-danger-500/40 bg-surface-overlay px-3.5 py-2 text-[0.8125rem] text-danger-400">
          <AlertTriangle size={15} className="shrink-0" />
          {errorMsg}
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onEdgesDelete={onEdgesDelete}
        onEdgeClick={(_, edge) => history.run(removeEdgeCommand(deps, edge.target, edge.source))}
        onNodesDelete={onNodesDelete}
        onNodeDragStop={onNodeDragStop}
        onNodeClick={(_, node) => setSelectedId(node.id)}
        onNodeContextMenu={onNodeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onPaneClick={() => setSelectedId(null)}
        onInit={(instance) => {
          rfInstance.current = instance;
        }}
        proOptions={{ hideAttribution: true }}
        fitView
        colorMode="dark"
      >
        <Background color="oklch(30% 0.009 75)" gap={24} />
        <Controls />
        <MiniMap
          pannable
          zoomable
          maskColor="oklch(15.5% 0.007 75 / 70%)"
          nodeColor={(n) => {
            const status = (n.data as NodeCardData).status;
            if (status === "completed") return "oklch(58% 0.1 148)";
            if (status === "available") return "oklch(72% 0.14 76)";
            return "oklch(30% 0.009 75)";
          }}
        />
      </ReactFlow>

      {contextMenu && (
        <Menu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          items={contextMenu.nodeId ? nodeContextMenuItems : canvasContextMenuItems}
        />
      )}

      {settingsMenuPos && (
        <Menu
          x={settingsMenuPos.x}
          y={settingsMenuPos.y}
          onClose={() => setSettingsMenuPos(null)}
          items={[{ label: "Log out", icon: LogOut, onClick: logout }]}
        />
      )}

      {selectedNode && selectedStatus && (
        <NodePanel
          key={selectedNode.id}
          node={selectedNode}
          status={selectedStatus}
          existingCategories={existingCategories}
          onClose={() => setSelectedId(null)}
          onCommit={handlePanelCommit}
          onDuplicate={duplicateNode}
          onDelete={deleteNode}
        />
      )}
    </div>
  );
}
