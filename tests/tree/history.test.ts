import { describe, it, expect, vi } from "vitest";
import { createHistoryStore } from "@/app/tree/history";
import type { Command } from "@/app/tree/commands";

function makeCommand(log: string[], name: string): Command {
  return {
    redo: () => log.push(`${name}-redo`),
    undo: () => log.push(`${name}-undo`),
  };
}

describe("createHistoryStore", () => {
  it("starts with nothing to undo or redo", () => {
    const store = createHistoryStore();
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
  });

  it("run() executes redo immediately and enables undo", () => {
    const log: string[] = [];
    const store = createHistoryStore();
    store.run(makeCommand(log, "a"));
    expect(log).toEqual(["a-redo"]);
    expect(store.canUndo()).toBe(true);
    expect(store.canRedo()).toBe(false);
  });

  it("undo/redo replay the correct command lifecycle methods", () => {
    const log: string[] = [];
    const store = createHistoryStore();
    store.run(makeCommand(log, "a"));
    store.run(makeCommand(log, "b"));

    store.undo();
    expect(log).toEqual(["a-redo", "b-redo", "b-undo"]);
    expect(store.canUndo()).toBe(true);
    expect(store.canRedo()).toBe(true);

    store.undo();
    expect(log).toEqual(["a-redo", "b-redo", "b-undo", "a-undo"]);
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(true);

    store.redo();
    store.redo();
    expect(log).toEqual(["a-redo", "b-redo", "b-undo", "a-undo", "a-redo", "b-redo"]);
    expect(store.canUndo()).toBe(true);
    expect(store.canRedo()).toBe(false);
  });

  it("running a new command after an undo clears the redo stack", () => {
    const log: string[] = [];
    const store = createHistoryStore();
    store.run(makeCommand(log, "a"));
    store.undo();
    expect(store.canRedo()).toBe(true);

    store.run(makeCommand(log, "c"));
    expect(store.canRedo()).toBe(false);
  });

  it("undo/redo are no-ops on empty stacks", () => {
    const store = createHistoryStore();
    expect(() => store.undo()).not.toThrow();
    expect(() => store.redo()).not.toThrow();
  });

  it("invokes the onChange callback after run/undo/redo", () => {
    const onChange = vi.fn();
    const store = createHistoryStore(onChange);
    const log: string[] = [];
    store.run(makeCommand(log, "a"));
    store.undo();
    store.redo();
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});
