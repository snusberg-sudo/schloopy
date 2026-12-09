import { create } from "zustand";
import type { CommandCtx } from "../core/commands";
import { commit, createHistory, redo, undo, type History } from "../core/history";
import { createDiagram, type Diagram } from "../core/model";
import type { View } from "../canvas/viewMath";
import { diagramCommandCtx } from "../icons/myIcons";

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
  /** Monotonic counter incremented on every `loadDiagram` call (including same-id conflict reloads). */
  loadCount: number;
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

/** `selection` without the ids that no longer name an item of `d` (the same array if none went). */
function prunedSelection(selection: string[], d: Diagram): string[] {
  if (selection.length === 0) return selection;
  const alive = new Set([...d.nodes, ...d.connectors, ...d.zones, ...d.texts].map((i) => i.id));
  const kept = selection.filter((id) => alive.has(id));
  return kept.length === selection.length ? selection : kept;
}

/** Every change of the present diagram goes through here, so the selection never outlives its items. */
const adopt = (s: EditorState, history: History): Pick<EditorState, "history" | "selection"> => ({
  history,
  selection: prunedSelection(s.selection, history.present),
});

export const useEditor = create<EditorState>()((set, get) => ({
  history: createHistory(createDiagram("Untitled diagram")),
  selection: [],
  mode: "edit",
  tool: "select",
  view: { panX: 0, panY: 0, zoom: 1 },
  interacting: false,
  loadCount: 0,

  dispatch(fn) {
    const { history } = get();
    const next = fn(history.present, diagramCommandCtx(history.present));
    if (next === null) return false;
    const committed = commit(history, next);
    if (committed !== history) set((s) => adopt(s, committed));
    return true;
  },
  undo: () => set((s) => adopt(s, undo(s.history))),
  redo: () => set((s) => adopt(s, redo(s.history))),
  select: (ids, additive = false) =>
    set((s) => ({ selection: additive ? [...new Set([...s.selection, ...ids])] : [...new Set(ids)] })),
  clearSelection: () => set({ selection: [] }),
  setMode: (mode) => set({ mode }),
  setTool: (tool) => set({ tool }),
  setView: (view) => set({ view }),
  setInteracting: (interacting) => set({ interacting }),
  loadDiagram: (d) =>
    set((s) => ({
      history: createHistory(d),
      selection: [],
      view: d.view,
      loadCount: s.loadCount + 1,
    })),
}));

/** The diagram being edited. */
export const useDiagram = (): Diagram => useEditor((s) => s.history.present);
