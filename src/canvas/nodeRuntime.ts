import { create } from "zustand";
import { useEditor } from "../store/editorStore";

/** Latest live `onRead` caption reported by each mounted figure, keyed by node id. */
export const useFigureReadouts = create<{
  readouts: Record<string, string>;
  setReadout(nodeId: string, text: string): void;
  clearReadout(nodeId: string): void;
}>()((set) => ({
  readouts: {},
  setReadout: (nodeId, text) =>
    set((s) => (s.readouts[nodeId] === text ? s : { readouts: { ...s.readouts, [nodeId]: text } })),
  clearReadout: (nodeId) =>
    set((s) => {
      if (!(nodeId in s.readouts)) return s;
      const next = { ...s.readouts };
      delete next[nodeId];
      return { readouts: next };
    }),
}));

/** Transient intensity preview while dragging the Inspector slider (commits one undo step on release). */
export const useIntensityPreview = create<{
  preview: { nodeId: string; intensity: number } | null;
  setPreview(nodeId: string, intensity: number): void;
  clearPreview(): void;
}>()((set) => ({
  preview: null,
  setPreview: (nodeId, intensity) => set({ preview: { nodeId, intensity } }),
  clearPreview: () => set({ preview: null }),
}));

/** Which node's popover is currently open in View mode, if any. */
export const useNodePopover = create<{
  nodeId: string | null;
  open(nodeId: string): void;
  close(): void;
}>()((set) => ({
  nodeId: null,
  open: (nodeId) => set({ nodeId }),
  close: () => set({ nodeId: null }),
}));

/** Ephemeral rest state while exporting so playing figures settle without mutating undo history. */
export const useExportRest = create<{
  exportRest: boolean;
  setExportRest(exportRest: boolean): void;
}>()((set) => ({
  exportRest: false,
  setExportRest: (exportRest) => set({ exportRest }),
}));

useEditor.subscribe((state, prev) => {
  const diagramChanged =
    state.history.present.id !== prev.history.present.id || state.loadCount !== prev.loadCount;
  if (diagramChanged || (prev.mode === "view" && state.mode !== "view")) {
    if (useNodePopover.getState().nodeId !== null) {
      useNodePopover.getState().close();
    }
  }
});
