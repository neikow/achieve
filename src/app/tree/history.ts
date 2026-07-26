import type { Command } from "./commands";

export type HistoryStore = {
  run: (command: Command) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
};

/** Plain (non-React) undo/redo command stack. */
export function createHistoryStore(onChange?: () => void): HistoryStore {
  const past: Command[] = [];
  const future: Command[] = [];

  return {
    run(command) {
      command.redo();
      past.push(command);
      future.length = 0;
      onChange?.();
    },
    undo() {
      const command = past.pop();
      if (!command) return;
      command.undo();
      future.push(command);
      onChange?.();
    },
    redo() {
      const command = future.pop();
      if (!command) return;
      command.redo();
      past.push(command);
      onChange?.();
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
  };
}
