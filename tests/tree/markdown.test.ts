import { describe, it, expect } from "vitest";
import { exportToMarkdown, parseMarkdown } from "@/app/tree/markdown";
import type { ApiNode, ApiEdge } from "@/app/tree/types";

function makeNode(overrides: Partial<ApiNode> & { id: string; title: string }): ApiNode {
  return {
    userId: "u1",
    notes: "",
    category: "",
    tags: [],
    dueDate: null,
    icon: "",
    posX: 0,
    posY: 0,
    completedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("parseMarkdown", () => {
  it("parses headings into nodes with metadata and notes", () => {
    const { nodes } = parseMarkdown(`# Learn Rust

## Install toolchain
- category: Setup
- tags: rust, setup
- icon: wrench
- status: done

Grab rustup from the website.

## Learn ownership
- category: Fundamentals
- status: todo
`);

    expect(nodes).toHaveLength(2);
    expect(nodes[0].title).toBe("Install toolchain");
    expect(nodes[0].category).toBe("Setup");
    expect(nodes[0].tags).toEqual(["rust", "setup"]);
    expect(nodes[0].icon).toBe("wrench");
    expect(nodes[0].completedAt).not.toBeNull();
    expect(nodes[0].notes).toContain("Grab rustup from the website.");

    expect(nodes[1].title).toBe("Learn ownership");
    expect(nodes[1].tags).toEqual([]);
    expect(nodes[1].completedAt).toBeNull();
  });

  it("wires requires into edges between the parsed nodes", () => {
    const { nodes, edges } = parseMarkdown(`## Install toolchain

## Learn ownership
- requires: Install toolchain

## Build a CLI tool
- requires: Install toolchain, Learn ownership
`);

    const byTitle = new Map(nodes.map((n) => [n.title, n.id]));
    expect(edges).toHaveLength(3);
    expect(edges).toContainEqual({
      id: `${byTitle.get("Learn ownership")}:${byTitle.get("Install toolchain")}`,
      nodeId: byTitle.get("Learn ownership"),
      prerequisiteId: byTitle.get("Install toolchain"),
    });
    expect(edges).toContainEqual({
      id: `${byTitle.get("Build a CLI tool")}:${byTitle.get("Learn ownership")}`,
      nodeId: byTitle.get("Build a CLI tool"),
      prerequisiteId: byTitle.get("Learn ownership"),
    });
  });

  it("drops requires that don't match any title in the document", () => {
    const { edges } = parseMarkdown(`## Solo node
- requires: Nonexistent node
`);
    expect(edges).toHaveLength(0);
  });

  it("falls back to an empty icon for keys outside the known set", () => {
    const { nodes } = parseMarkdown(`## Node
- icon: not-a-real-icon
`);
    expect(nodes[0].icon).toBe("");
  });

  it("ignores content before the first heading", () => {
    const { nodes } = parseMarkdown(`# Title only, no nodes yet\nsome stray text\n`);
    expect(nodes).toHaveLength(0);
  });
});

describe("exportToMarkdown", () => {
  it("round-trips title, category, tags, icon, status and requires through parseMarkdown", () => {
    const a = makeNode({
      id: "a",
      title: "Install toolchain",
      category: "Setup",
      tags: ["rust", "setup"],
      icon: "wrench",
      completedAt: "2026-01-02T00:00:00.000Z",
    });
    const b = makeNode({ id: "b", title: "Learn ownership", category: "Fundamentals" });
    const edges: ApiEdge[] = [{ id: "b:a", nodeId: "b", prerequisiteId: "a" }];

    const markdown = exportToMarkdown("Learn Rust", [a, b], edges);
    const parsed = parseMarkdown(markdown);

    expect(parsed.nodes.map((n) => n.title)).toEqual(["Install toolchain", "Learn ownership"]);
    expect(parsed.nodes[0].category).toBe("Setup");
    expect(parsed.nodes[0].tags).toEqual(["rust", "setup"]);
    expect(parsed.nodes[0].icon).toBe("wrench");
    expect(parsed.nodes[0].completedAt).not.toBeNull();
    expect(parsed.nodes[1].tags).toEqual([]);
    expect(parsed.nodes[1].completedAt).toBeNull();

    const byTitle = new Map(parsed.nodes.map((n) => [n.title, n.id]));
    expect(parsed.edges).toEqual([
      { id: `${byTitle.get("Learn ownership")}:${byTitle.get("Install toolchain")}`, nodeId: byTitle.get("Learn ownership"), prerequisiteId: byTitle.get("Install toolchain") },
    ]);
  });

  it("strips notes HTML down to plain text", () => {
    const a = makeNode({ id: "a", title: "Node", notes: "<p>First line</p><p>Second line</p>" });
    const markdown = exportToMarkdown("Graph", [a], []);
    expect(markdown).toContain("First line\nSecond line");
  });

  it("falls back to Untitled for a blank title", () => {
    const a = makeNode({ id: "a", title: "" });
    const markdown = exportToMarkdown("Graph", [a], []);
    expect(markdown).toContain("## Untitled");
  });
});
