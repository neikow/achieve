"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Panel,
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
import {
  Plus,
  Minus,
  Undo2,
  Redo2,
  LayoutGrid,
  DoorOpen,
  Copy,
  Trash2,
  Check,
  Group,
  Maximize,
  Search,
  Download,
  Upload,
  GraduationCap,
  Keyboard,
  Pencil,
  Clock,
  MoreHorizontal,
} from "lucide-react";
import NodeCard, { type NodeCardData } from "@/components/NodeCard";
import NodePanel from "@/components/NodePanel";
import Button from "@/components/ui/Button";
import IconButton from "@/components/ui/IconButton";
import Menu, { type MenuItem } from "@/components/ui/Menu";
import TextPromptPopover from "@/components/ui/TextPromptPopover";
import ImportPopover from "@/components/ui/ImportPopover";
import SearchPopover from "@/components/ui/SearchPopover";
import ShortcutsPopover from "@/components/ui/ShortcutsPopover";
import BulkEditPopover from "@/components/ui/BulkEditPopover";
import { normalizeTags } from "@/lib/tags";
import type { ApiNode, ApiEdge, ApiTab, NodeStatus } from "./types";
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
  type Command,
} from "./commands";
import { useTreeHistory } from "./useTreeHistory";
import { computeLayout, NODE_WIDTH, NODE_HEIGHT } from "./dagreLayout";
import { useCompletionSound } from "./useCompletionSound";
import type { ShowToastFn } from "./useToast";
import type { ConfirmFn } from "./useConfirm";
import { isSelectionGroupable } from "@/lib/groupSelection";
import { exportToMarkdown, parseMarkdown } from "./markdown";
import { buildLearnPrompt } from "./learnPrompt";
import { computeDueUrgency, formatDueLabel } from "./dueStatus";

const nodeTypes = { achievement: NodeCard };
const LINKED_NODE_OFFSET_Y = 160;

type ContextMenuState = { x: number; y: number; nodeId?: string; flowPos?: { x: number; y: number } };
type EdgeMenuState = { x: number; y: number; nodeId: string; prerequisiteId: string };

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
    title: "",
    notes: "",
    category: "",
    tags: [],
    dueDate: null,
    icon: "",
    posX: 0,
    posY: 0,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function isEditableElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
}

type TreeCanvasProps = {
  tabId: string | null;
  tabs: ApiTab[];
  reloadToken: number;
  onTabsChanged: () => void;
  onEnterTab: (tabId: string) => void;
  onUngroupTab: (tabId: string) => void;
  onDeleteTab: (tabId: string) => void;
  onExitTab: () => void;
  // Toast/confirm state lives once in the parent page (which renders <Toast>/the confirm
  // dialog) and is threaded down here, rather than each instantiating its own — two
  // independent instances would risk two toasts rendering on top of each other.
  showError: ShowToastFn;
  showInfo: ShowToastFn;
  confirm: ConfirmFn;
};

export default function TreeCanvas({
  tabId,
  tabs,
  reloadToken,
  onTabsChanged,
  onEnterTab,
  onUngroupTab,
  onDeleteTab,
  onExitTab,
  showError,
  showInfo,
  confirm,
}: TreeCanvasProps) {
  const router = useRouter();
  const [state, setState] = useState<TreeState>({ nodes: [], edges: [] });
  const [ghosts, setGhosts] = useState<TreeState>({ nodes: [], edges: [] });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [edgeMenu, setEdgeMenu] = useState<EdgeMenuState | null>(null);
  const [groupPrompt, setGroupPrompt] = useState<{ x: number; y: number } | null>(null);
  const [searchAnchor, setSearchAnchor] = useState<{ x: number; y: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [dueFilterActive, setDueFilterActive] = useState(false);
  const [bulkEditAnchor, setBulkEditAnchor] = useState<{ x: number; bottom: number } | null>(null);
  const [learnPromptPos, setLearnPromptPos] = useState<{ x: number; y: number } | null>(null);
  const [moreMenuPos, setMoreMenuPos] = useState<{ x: number; y: number } | null>(null);
  const rfInstance = useRef<ReactFlowInstance<FlowNode<NodeCardData>, Edge> | null>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const bulkEditButtonRef = useRef<HTMLButtonElement>(null);
  const history = useTreeHistory();
  const playCompleteSound = useCompletionSound();

  const nodesUrl = tabId ? `/api/tabs/${tabId}/nodes` : "/api/nodes";

  const deps: CommandDeps = useMemo(() => ({ setState, onError: showError }), [showError]);

  useEffect(() => {
    (async () => {
      const res = await fetch(nodesUrl);
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) {
        // Most commonly: this tab was deleted (elsewhere, or by deleting its placeholder
        // node) since the tab bar's list was last refreshed. Bounce back to the main graph
        // instead of rendering a broken view off a 404 body.
        showError(tabId ? "That tab no longer exists" : "Couldn't load the graph");
        setLoading(false);
        if (tabId) onExitTab();
        return;
      }
      const data = await res.json();
      setState({ nodes: data.nodes, edges: data.edges });
      setGhosts({ nodes: data.ghostNodes ?? [], edges: data.ghostEdges ?? [] });
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodesUrl, reloadToken, router]);

  const byId = useMemo(() => new Map(state.nodes.map((n) => [n.id, n])), [state.nodes]);
  const tabByNestedNodeId = useMemo(() => new Map(tabs.map((t) => [t.nestedNodeId, t])), [tabs]);

  const existingCategories = useMemo(
    () => Array.from(new Set(state.nodes.map((n) => n.category).filter(Boolean))).sort(),
    [state.nodes]
  );

  const existingTags = useMemo(
    () => Array.from(new Set(state.nodes.flatMap((n) => n.tags))).sort(),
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
      icon: source.icon,
      category: source.category,
      tags: source.tags,
      posX: source.posX,
      posY: source.posY + (direction === "above" ? -LINKED_NODE_OFFSET_Y : LINKED_NODE_OFFSET_Y),
    };
    const createCmd = createNodeCommand(deps, newNode, tabId ?? undefined);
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

  function insertNodeOnEdge(nodeId: string, prerequisiteId: string) {
    const node = byId.get(nodeId);
    const prerequisite = byId.get(prerequisiteId);
    if (!node || !prerequisite) return;

    const newNode = {
      ...blankNode(crypto.randomUUID()),
      userId: node.userId,
      icon: prerequisite.icon,
      category: prerequisite.category,
      tags: prerequisite.tags,
      posX: (node.posX + prerequisite.posX) / 2,
      posY: (node.posY + prerequisite.posY) / 2,
    };

    const removeCmd = removeEdgeCommand(deps, nodeId, prerequisiteId);
    const createCmd = createNodeCommand(deps, newNode, tabId ?? undefined);
    const edgeCmd1 = addEdgeCommand(deps, newNode.id, prerequisiteId);
    const edgeCmd2 = addEdgeCommand(deps, nodeId, newNode.id);

    const nextNodes = [...state.nodes, newNode];
    const nextEdges = [
      ...state.edges.filter((e) => !(e.nodeId === nodeId && e.prerequisiteId === prerequisiteId)),
      { id: `${newNode.id}:${prerequisiteId}`, nodeId: newNode.id, prerequisiteId },
      { id: `${nodeId}:${newNode.id}`, nodeId, prerequisiteId: newNode.id },
    ];
    const layoutCmd = buildAutoArrangeCommand(nextNodes, nextEdges);

    history.run(combineCommands([removeCmd, createCmd, edgeCmd1, edgeCmd2, ...(layoutCmd ? [layoutCmd] : [])]));
    setSelectedId(newNode.id);
  }

  // Drives both the search popover's result list (below) and, via matchIds, dimming
  // every non-matching node directly on the canvas — the same query does both jobs.
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return state.nodes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [state.nodes, searchQuery]);

  const searchMatchIds = useMemo(() => (searchMatches ? new Set(searchMatches.map((n) => n.id)) : null), [searchMatches]);

  // Overdue/due-soon count for the toolbar badge — independent of any active filter, so
  // it always reflects the true count regardless of what's currently dimmed.
  const dueSoonCount = useMemo(() => {
    const now = new Date();
    return state.nodes.filter((n) => {
      const urgency = computeDueUrgency(n.dueDate, n.completedAt, now);
      return urgency === "overdue" || urgency === "soon";
    }).length;
  }, [state.nodes]);

  // Deliberately NOT derived from selectedId/selectedIds: React Flow owns `.selected` itself
  // (it sets it internally on click/marquee-select). Feeding our own selection state back in
  // here would make flowNodes depend on the very selection state that onSelectionChange below
  // produces from the resulting nodes — a cycle that free-runs as an infinite render loop.
  const flowNodes: FlowNode<NodeCardData>[] = useMemo(() => {
    const now = new Date();
    const real = state.nodes.map((n) => {
      const isTab = tabByNestedNodeId.has(n.id);
      const dueUrgency = computeDueUrgency(n.dueDate, n.completedAt, now);
      const dueUrgent = dueUrgency === "overdue" || dueUrgency === "soon";
      return {
        id: n.id,
        type: "achievement",
        position: { x: n.posX, y: n.posY },
        // Deleting a tab's placeholder must go through Ungroup (edge rewiring, tab-list
        // refresh) — see onNodesDelete below.
        deletable: !isTab,
        data: {
          title: n.title,
          category: n.category,
          icon: n.icon,
          status: computeStatus(n, state.edges, byId),
          isTab,
          dimmed:
            (searchMatchIds !== null && !searchMatchIds.has(n.id)) || (dueFilterActive && !dueUrgent),
          dueLabel: dueUrgent && n.dueDate ? formatDueLabel(n.dueDate, now) : undefined,
          dueUrgent: dueUrgent ? (dueUrgency as "overdue" | "soon") : undefined,
          onAddAbove: () => addLinkedNode(n, "above"),
          onAddBelow: () => addLinkedNode(n, "below"),
          onToggleComplete: isTab ? undefined : () => toggleComplete(n.id),
          onRenameCommit: (title: string) => renameNode(n.id, title),
        },
      };
    });
    const ghostNodes: FlowNode<NodeCardData>[] = ghosts.nodes.map((n) => ({
      id: n.id,
      type: "achievement",
      position: { x: n.posX, y: n.posY },
      draggable: false,
      selectable: false,
      connectable: false,
      data: {
        title: n.title,
        category: n.category,
        icon: n.icon,
        status: n.completedAt ? "completed" : "available",
        ghost: true,
      },
    }));
    return [...real, ...ghostNodes];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.nodes, state.edges, byId, tabByNestedNodeId, ghosts.nodes, searchMatchIds, dueFilterActive]);

  const flowEdges: Edge[] = useMemo(() => {
    const real = state.edges.map((e) => ({
      id: e.id,
      source: e.prerequisiteId,
      target: e.nodeId,
      animated: !byId.get(e.prerequisiteId)?.completedAt,
      style: { stroke: byId.get(e.prerequisiteId)?.completedAt ? "oklch(58% 0.1 148)" : "oklch(39% 0.011 75)" },
    }));
    const ghostEdges: Edge[] = ghosts.edges.map((e) => ({
      id: e.id,
      source: e.prerequisiteId,
      target: e.nodeId,
      selectable: false,
      deletable: false,
      reconnectable: false,
      data: { ghost: true },
      style: { stroke: "oklch(39% 0.011 75)", strokeDasharray: "4 4", opacity: 0.5 },
    }));
    return [...real, ...ghostEdges];
  }, [state.edges, byId, ghosts.edges]);

  const [nodes, setNodes, onNodesChange] = useNodesState(flowNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(flowEdges);
  // Lets the keydown handler below read current selection without needing `nodes` in its
  // effect deps (which changes on every drag/edit and would tear down/re-add the listener).
  const nodesRef = useRef(nodes);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    // Re-apply whatever React Flow currently has marked as selected onto the fresh node
    // objects, so a resync (after any mutation) doesn't wipe out the user's selection.
    setNodes((current) => {
      const selected = new Set(current.filter((n) => n.selected).map((n) => n.id));
      return flowNodes.map((n) => (selected.has(n.id) ? { ...n, selected: true } : n));
    });
  }, [flowNodes, setNodes]);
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
  //
  // Tab placeholder nodes opt out of this via `deletable: false` on the flow node (see
  // flowNodes below), so they never reach here — deleting one like a normal node would
  // cascade-delete the Tab row (dumping its members back into the main graph with none
  // of the boundary-edge rewiring the dedicated Ungroup action does) and leave the tab
  // bar showing a stale entry that 404s when clicked. Ungroup is the only supported way
  // to dissolve a tab.
  function onNodesDelete(deleted: FlowNode[]) {
    const cmds = deleted
      .map((n) => byId.get(n.id))
      .filter((node): node is ApiNode => node !== undefined)
      .map((node) => {
        const incidentEdges = state.edges.filter((e) => e.nodeId === node.id || e.prerequisiteId === node.id);
        return deleteNodeCommand(deps, node, incidentEdges, tabId ?? undefined);
      });
    if (cmds.length === 0) return;
    history.run(cmds.length === 1 ? cmds[0] : combineCommands(cmds));
    setSelectedId((id) => (deleted.some((n) => n.id === id) ? null : id));
  }

  // Gates React Flow's own delete path (Backspace/Delete on a selection) behind the same
  // confirmation as the explicit Delete action, so keyboard deletion isn't a silent
  // one-keypress data loss while every other delete path asks first. Resolving before RF
  // touches its internal state means there's no optimistic removal to roll back on cancel.
  // Edge-only deletions (no nodes involved) skip the prompt — links are low-stakes and
  // already a single undoable click to remove.
  const onBeforeDelete = useCallback(
    async ({ nodes: toDelete }: { nodes: FlowNode[]; edges: Edge[] }) => {
      if (toDelete.length === 0) return true;
      const count = toDelete.length;
      return confirm(count === 1 ? "Delete this node?" : `Delete ${count} nodes?`, "This can be undone with Ctrl/Cmd+Z.", {
        danger: true,
        confirmLabel: "Delete",
      });
    },
    [confirm]
  );

  function createNodeAt(x: number, y: number) {
    const node = blankNode(crypto.randomUUID());
    node.posX = x;
    node.posY = y;
    history.run(createNodeCommand(deps, node, tabId ?? undefined));
    setSelectedId(node.id);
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
    if ((node.data as NodeCardData).ghost) return;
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
    history.run(duplicateNodeCommand(deps, source, tabId ?? undefined));
  }

  async function deleteNode(id: string) {
    const node = byId.get(id);
    if (!node) return;
    const ok = await confirm("Delete this node?", "This can be undone with Ctrl/Cmd+Z.", {
      danger: true,
      confirmLabel: "Delete",
    });
    if (!ok) return;
    const incidentEdges = state.edges.filter((e) => e.nodeId === id || e.prerequisiteId === id);
    history.run(deleteNodeCommand(deps, node, incidentEdges, tabId ?? undefined));
    setSelectedId(null);
  }

  function autoArrange() {
    const layoutCmd = buildAutoArrangeCommand(state.nodes, state.edges);
    if (layoutCmd) history.run(layoutCmd);
  }

  const graphTitle = tabId ? (tabs.find((t) => t.id === tabId)?.name ?? "Tab") : "Main graph";

  const searchResults = useMemo(
    () => (searchMatches ?? []).slice(0, 8).map((n) => ({ id: n.id, title: n.title, category: n.category, tags: n.tags, icon: n.icon })),
    [searchMatches]
  );

  function openSearch() {
    const rect = searchButtonRef.current?.getBoundingClientRect();
    setSearchAnchor(rect ? { x: rect.left, y: rect.bottom + 6 } : { x: 16, y: 56 });
  }

  function selectSearchResult(id: string) {
    setSearchAnchor(null);
    setSearchQuery("");
    const node = byId.get(id);
    if (!node) return;
    setSelectedId(id);
    rfInstance.current?.setCenter(node.posX + NODE_WIDTH / 2, node.posY + NODE_HEIGHT / 2, {
      zoom: rfInstance.current.getZoom(),
      duration: 400,
    });
  }

  function exportGraph() {
    const markdown = exportToMarkdown(graphTitle, state.nodes, state.edges);
    const filename = `${graphTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "graph"}.md`;
    const blob = new Blob([markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showInfo(`Exported ${state.nodes.length} node${state.nodes.length === 1 ? "" : "s"} to ${filename}`);
  }

  function runImport(text: string) {
    setImportOpen(false);
    const { nodes: importedNodes, edges: importedEdges } = parseMarkdown(text);
    if (importedNodes.length === 0) {
      showError("Import: no \"## \" node headings found in that document");
      return;
    }
    const createCmds = importedNodes.map((n) => createNodeCommand(deps, n, tabId ?? undefined));
    const edgeCmds = importedEdges.map((e) => addEdgeCommand(deps, e.nodeId, e.prerequisiteId));
    const nextNodes = [...state.nodes, ...importedNodes];
    const nextEdges = [...state.edges, ...importedEdges];
    const layoutCmd = buildAutoArrangeCommand(nextNodes, nextEdges);
    history.run(combineCommands([...createCmds, ...edgeCmds, ...(layoutCmd ? [layoutCmd] : [])]));
    showInfo(`Imported ${importedNodes.length} node${importedNodes.length === 1 ? "" : "s"}`);
  }

  function openLearnPrompt() {
    const rect = moreButtonRef.current?.getBoundingClientRect();
    setLearnPromptPos(rect ? { x: rect.left, y: rect.bottom + 6 } : { x: 16, y: 56 });
  }

  function openMoreMenu() {
    const rect = moreButtonRef.current?.getBoundingClientRect();
    setMoreMenuPos(rect ? { x: rect.left, y: rect.bottom + 6 } : { x: 16, y: 56 });
  }

  function copyLearnPrompt(subject: string) {
    setLearnPromptPos(null);
    navigator.clipboard.writeText(buildLearnPrompt(subject)).then(
      () => showInfo("Prompt copied — paste it into your AI, then Import the result here."),
      () => showError("Couldn't copy the prompt to your clipboard")
    );
  }

  const groupable = useMemo(
    () => selectedIds.length >= 2 && isSelectionGroupable(selectedIds, state.edges),
    [selectedIds, state.edges]
  );

  function openGroupPrompt(pos?: { x: number; y: number }) {
    if (selectedIds.length < 2 || !groupable) return;
    setGroupPrompt(pos ?? { x: window.innerWidth / 2 - 120, y: 120 });
  }

  function openBulkEdit() {
    const rect = bulkEditButtonRef.current?.getBoundingClientRect();
    setBulkEditAnchor(rect ? { x: rect.left, bottom: window.innerHeight - rect.top + 8 } : { x: 16, bottom: 80 });
  }

  // Category is set on every selected node (blank = leave unchanged); tags are unioned
  // onto each node's existing tags rather than replacing them, since a bulk "replace"
  // would wipe out whatever per-node tags already differed.
  function applyBulkEdit(patch: { category?: string; addTags: string[] }) {
    setBulkEditAnchor(null);
    const cmds = selectedIds
      .map((id) => {
        const current = byId.get(id);
        if (!current) return null;
        const fieldPatch: NodeFieldPatch = {};
        if (patch.category !== undefined) fieldPatch.category = patch.category;
        if (patch.addTags.length > 0) fieldPatch.tags = normalizeTags([...current.tags, ...patch.addTags]);
        const { prev, next } = buildFieldPatchDiff(current, fieldPatch);
        if (Object.keys(next).length === 0) return null;
        return updateNodeCommand(deps, id, prev, next);
      })
      .filter((cmd): cmd is Command => cmd !== null);
    if (cmds.length === 0) return;
    history.run(cmds.length === 1 ? cmds[0] : combineCommands(cmds));
  }

  async function submitGroup(name: string) {
    setGroupPrompt(null);
    const res = await fetch("/api/tabs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, nodeIds: selectedIds }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(`Group into tab: ${data.error ?? "could not create tab"}`);
      return;
    }
    const { tab } = await res.json();
    setSelectedIds([]);
    onTabsChanged();
    onEnterTab(tab.id);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableElement(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "g") {
        e.preventDefault();
        openGroupPrompt();
      } else if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        openSearch();
      } else if (!mod && e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (!mod && (e.key === "Backspace" || e.key === "Delete")) {
        // Tab placeholders opt out of React Flow's own delete handling (deletable: false
        // on the flow node, see flowNodes above) — that silently no-ops on Backspace with
        // no indication why, so surface a toast explaining the actual path instead.
        const selectedTab = nodesRef.current.find((n) => n.selected && (n.data as NodeCardData).isTab);
        if (selectedTab) showInfo("Tabs can't be deleted directly — right-click it and choose Ungroup or Delete tab.");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds, groupable]);

  const nodeContextMenuItems: MenuItem[] = useMemo(() => {
    if (!contextMenu?.nodeId) return [];
    const node = byId.get(contextMenu.nodeId);
    if (!node) return [];
    const status = computeStatus(node, state.edges, byId);
    const completed = node.completedAt !== null;
    const isTab = tabByNestedNodeId.has(node.id);
    const tab = tabByNestedNodeId.get(node.id);

    const items: MenuItem[] = [];
    if (selectedIds.includes(node.id) && selectedIds.length >= 2) {
      items.push({
        label: "Group into tab",
        icon: Group,
        disabled: !groupable,
        onClick: () => openGroupPrompt({ x: contextMenu.x, y: contextMenu.y }),
      });
    }
    if (isTab && tab) {
      items.push({ label: "Open tab", icon: LayoutGrid, onClick: () => onEnterTab(tab.id) });
      items.push({ label: "Ungroup", onClick: () => onUngroupTab(tab.id) });
      items.push({ label: "Delete tab", icon: Trash2, variant: "danger", onClick: () => onDeleteTab(tab.id) });
    } else {
      items.push({
        label: completed ? "Mark incomplete" : "Mark complete",
        icon: Check,
        disabled: !completed && status === "locked",
        onClick: () => toggleComplete(node.id),
      });
      items.push({ label: "Duplicate", icon: Copy, onClick: () => duplicateNode(node.id) });
      items.push({ label: "Delete", icon: Trash2, variant: "danger", onClick: () => deleteNode(node.id) });
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextMenu, byId, state.edges, selectedIds, groupable, tabByNestedNodeId]);

  const canvasContextMenuItems: MenuItem[] = useMemo(() => {
    if (!contextMenu?.flowPos) return [];
    const { x, y } = contextMenu.flowPos;
    return [{ label: "Add node here", icon: Plus, onClick: () => createNodeAt(x, y) }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextMenu]);

  const selectedNode = selectedId ? byId.get(selectedId) ?? null : null;
  const selectedStatus = selectedNode ? computeStatus(selectedNode, state.edges, byId) : null;
  const selectedNodeTab = selectedNode ? tabByNestedNodeId.get(selectedNode.id) : undefined;

  if (loading) {
    return <div className="flex h-screen items-center justify-center bg-surface text-ink-muted">Loading…</div>;
  }

  return (
    <div className="h-full w-full bg-surface" onDoubleClick={onPaneDoubleClick}>
      <div className="absolute inset-x-4 top-4 z-10 flex items-center justify-between">
        <div className="flex items-center gap-1 rounded-md border border-border bg-surface-raised p-1">
          {tabId && (
            <>
              <Button variant="ghost" size="sm" onClick={onExitTab} title="Back to main graph">
                <DoorOpen size={15} />
                Exit tab
              </Button>
              <div className="mx-1 h-5 w-px bg-border" aria-hidden />
            </>
          )}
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

        <div className="flex items-center gap-1 rounded-md border border-border bg-surface-raised p-1">
          {(dueSoonCount > 0 || dueFilterActive) && (
            <>
              <Button
                variant={dueFilterActive ? "primary" : "ghost"}
                size="sm"
                onClick={() => setDueFilterActive((v) => !v)}
                title={dueFilterActive ? "Showing only overdue/due-soon nodes" : "Show only overdue/due-soon nodes"}
              >
                <Clock size={15} />
                Due
                {dueSoonCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                      dueFilterActive ? "bg-accent-ink text-accent-400" : "bg-danger-500/20 text-danger-400"
                    }`}
                  >
                    {dueSoonCount}
                  </span>
                )}
              </Button>
              <div className="mx-1 h-5 w-px bg-border" aria-hidden />
            </>
          )}
          <Button ref={searchButtonRef} variant="ghost" size="sm" onClick={openSearch} title="Search nodes (Ctrl/Cmd+F)">
            <Search size={15} />
            Search
          </Button>
          <div className="mx-1 h-5 w-px bg-border" aria-hidden />
          <IconButton
            label="Keyboard shortcuts (?)"
            onClick={() => setShortcutsOpen(true)}
            className="h-6 w-6 text-ink-muted hover:bg-surface-overlay hover:text-ink"
          >
            <Keyboard size={15} />
          </IconButton>
          <IconButton
            ref={moreButtonRef}
            label="More: learn a subject, import, export"
            onClick={openMoreMenu}
            className="h-6 w-6 text-ink-muted hover:bg-surface-overlay hover:text-ink"
          >
            <MoreHorizontal size={15} />
          </IconButton>
        </div>
      </div>

      {selectedIds.length >= 2 && (
        <div className="animate-fade-in absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-md border border-border bg-surface-overlay px-3 py-2 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]">
          <span className="text-[0.8125rem] text-ink-muted">{selectedIds.length} selected</span>
          <Button ref={bulkEditButtonRef} variant="secondary" size="sm" onClick={openBulkEdit}>
            <Pencil size={14} />
            Edit
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!groupable}
            title={groupable ? "Group into tab (Ctrl/Cmd+G)" : "Selection must be a single connected group with no gaps"}
            onClick={() => openGroupPrompt()}
          >
            <Group size={14} />
            Group into tab
          </Button>
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        // React Flow's own double-click-to-zoom is on by default and swallows the native
        // dblclick before our onDoubleClick handler (below, on the wrapper div) ever sees
        // it — that's the "double-click to add a node" affordance the empty state and
        // shortcuts sheet both advertise. We already have dedicated zoom controls, so turn
        // the built-in one off rather than fight over the same gesture.
        zoomOnDoubleClick={false}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onEdgesDelete={onEdgesDelete}
        onEdgeClick={(e, edge) => {
          if (edge.data?.ghost) return;
          setEdgeMenu({ x: e.clientX, y: e.clientY, nodeId: edge.target, prerequisiteId: edge.source });
        }}
        onNodesDelete={onNodesDelete}
        onBeforeDelete={onBeforeDelete}
        onNodeDragStop={onNodeDragStop}
        onNodeClick={(_, node) => {
          if ((node.data as NodeCardData).ghost) return;
          setSelectedId(node.id);
        }}
        onNodeContextMenu={onNodeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onPaneClick={() => setSelectedId(null)}
        onSelectionChange={({ nodes: selected }) => {
          const ids = selected.map((n) => n.id);
          setSelectedIds((prev) =>
            prev.length === ids.length && ids.every((id) => prev.includes(id)) ? prev : ids
          );
        }}
        onInit={(instance) => {
          rfInstance.current = instance;
        }}
        proOptions={{ hideAttribution: true }}
        fitView
        colorMode="dark"
      >
        <Background color="oklch(30% 0.009 75)" gap={24} />
        <Panel position="bottom-left" className="!m-4 flex flex-col gap-1 rounded-md border border-border bg-surface-raised p-1">
          <IconButton label="Zoom in" onClick={() => rfInstance.current?.zoomIn()} className="text-ink-muted hover:bg-surface-overlay hover:text-ink">
            <Plus size={15} />
          </IconButton>
          <IconButton label="Zoom out" onClick={() => rfInstance.current?.zoomOut()} className="text-ink-muted hover:bg-surface-overlay hover:text-ink">
            <Minus size={15} />
          </IconButton>
          <IconButton label="Fit view" onClick={() => rfInstance.current?.fitView()} className="text-ink-muted hover:bg-surface-overlay hover:text-ink">
            <Maximize size={15} />
          </IconButton>
        </Panel>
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

      {!loading && state.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="max-w-[280px] text-center">
            <p className="text-[0.9375rem] font-medium text-ink-muted">
              {tabId ? "This tab is empty" : "Nothing here yet"}
            </p>
            <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink-faint">
              {tabId
                ? "Add a node to start building this tab."
                : "Add a node, or double-click anywhere on the canvas, to create your first goal. Once you have a few, drag-select or Shift-click multiple nodes to group them into a tab."}
            </p>
          </div>
        </div>
      )}

      {contextMenu && (
        <Menu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          items={contextMenu.nodeId ? nodeContextMenuItems : canvasContextMenuItems}
        />
      )}

      {edgeMenu && (
        <Menu
          x={edgeMenu.x}
          y={edgeMenu.y}
          onClose={() => setEdgeMenu(null)}
          items={[
            {
              label: "Insert node in between",
              icon: Plus,
              onClick: () => insertNodeOnEdge(edgeMenu.nodeId, edgeMenu.prerequisiteId),
            },
            {
              label: "Delete link",
              icon: Trash2,
              variant: "danger",
              onClick: () => history.run(removeEdgeCommand(deps, edgeMenu.nodeId, edgeMenu.prerequisiteId)),
            },
          ]}
        />
      )}

      {groupPrompt && (
        <TextPromptPopover
          x={groupPrompt.x}
          y={groupPrompt.y}
          title="Name this tab"
          placeholder="Tab name"
          confirmLabel="Create tab"
          onConfirm={submitGroup}
          onCancel={() => setGroupPrompt(null)}
        />
      )}

      {searchAnchor && (
        <SearchPopover
          x={searchAnchor.x}
          y={searchAnchor.y}
          query={searchQuery}
          onQueryChange={setSearchQuery}
          results={searchResults}
          onSelect={selectSearchResult}
          onClose={() => {
            setSearchAnchor(null);
            setSearchQuery("");
          }}
        />
      )}

      {moreMenuPos && (
        <Menu
          x={moreMenuPos.x}
          y={moreMenuPos.y}
          onClose={() => setMoreMenuPos(null)}
          items={[
            { label: "Learn a subject", icon: GraduationCap, onClick: openLearnPrompt },
            { label: "Import from markdown", icon: Upload, onClick: () => setImportOpen(true) },
            { label: "Export to markdown", icon: Download, onClick: exportGraph },
          ]}
        />
      )}

      {learnPromptPos && (
        <TextPromptPopover
          x={learnPromptPos.x}
          y={learnPromptPos.y}
          title="Learn a subject"
          placeholder="e.g. Rust, watercolor painting…"
          confirmLabel="Copy prompt"
          onConfirm={copyLearnPrompt}
          onCancel={() => setLearnPromptPos(null)}
        />
      )}

      {importOpen && <ImportPopover onConfirm={runImport} onCancel={() => setImportOpen(false)} />}

      {shortcutsOpen && <ShortcutsPopover onClose={() => setShortcutsOpen(false)} />}

      {bulkEditAnchor && (
        <BulkEditPopover
          x={bulkEditAnchor.x}
          bottom={bulkEditAnchor.bottom}
          count={selectedIds.length}
          existingCategories={existingCategories}
          existingTags={existingTags}
          onApply={applyBulkEdit}
          onCancel={() => setBulkEditAnchor(null)}
        />
      )}

      {selectedNode && selectedStatus && (
        <NodePanel
          key={selectedNode.id}
          node={selectedNode}
          status={selectedStatus}
          existingCategories={existingCategories}
          existingTags={existingTags}
          tabInfo={
            selectedNodeTab
              ? {
                  memberCount: selectedNodeTab.memberCount,
                  onOpenTab: () => onEnterTab(selectedNodeTab.id),
                  onUngroup: () => onUngroupTab(selectedNodeTab.id),
                  onDelete: () => onDeleteTab(selectedNodeTab.id),
                }
              : undefined
          }
          onClose={() => setSelectedId(null)}
          onCommit={handlePanelCommit}
          onToggleComplete={toggleComplete}
          onDuplicate={duplicateNode}
          onDelete={deleteNode}
        />
      )}
    </div>
  );
}
