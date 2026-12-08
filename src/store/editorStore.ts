import { create } from "zustand";
import type { CommandCtx } from "../core/commands";
import { commit, createHistory, redo, undo, type History } from "../core/history";
import { createDiagram, type Diagram } from "../core/model";
import type { View } from "../canvas/viewMath";
import { footprintOf } from "../icons/registry";

export type Mode = "edit" | "view";
export type Tool = "select" | "connect" | "zone" | "text";

type EditorState = {
  history: History;
  selection: string[];
  mode: Mode;
  tool: Tool;
  view: View;
  /** True during a pan, wheel-zoom burst or drag; the canvas pauses figure animation meanwhile. */
  interacting: boolean;
  /** Commit the command's result. A returned null is a refusal (false, history untouched);
   * the same reference is a no-op (true, no history entry). */
  dispatch(fn: (d: Diagram, ctx: CommandCtx) => Diagram | null): boolean;
  undo(): void;
  redo(): void;
  select(ids: string[], additive?: boolean): void;
  clearSelection(): void;
  setMode(mode: Mode): void;
  setTool(tool: Tool): void;
  setView(view: View): void;
  setInteracting(interacting: boolean): void;
  /** Replace the whole diagram: resets history and selection, restores its saved view. */
  loadDiagram(d: Diagram): void;
};

const ctx: CommandCtx = { footprintOf };

export const useEditor = create<EditorState>()((set, get) => ({
  history: createHistory(createDiagram("Untitled diagram")),
  selection: [],
  mode: "edit",
  tool: "select",
  view: { panX: 0, panY: 0, zoom: 1 },
  interacting: false,

  dispatch(fn) {
    const { history } = get();
    const next = fn(history.present, ctx);
    if (next === null) return false;
    const committed = commit(history, next);
    if (committed !== history) set({ history: committed });
    return true;
  },
  undo: () => set((s) => ({ history: undo(s.history) })),
  redo: () => set((s) => ({ history: redo(s.history) })),
  select: (ids, additive = false) =>
    set((s) => ({ selection: additive ? [...new Set([...s.selection, ...ids])] : [...new Set(ids)] })),
  clearSelection: () => set({ selection: [] }),
  setMode: (mode) => set({ mode }),
  setTool: (tool) => set({ tool }),
  setView: (view) => set({ view }),
  setInteracting: (interacting) => set({ interacting }),
  loadDiagram: (d) => set({ history: createHistory(d), selection: [], view: d.view }),
}));

/** The diagram being edited. */
export const useDiagram = (): Diagram => useEditor((s) => s.history.present);
