import type { Diagram } from "./core/model";
import { loadDiagram } from "./core/schema";
import { useEditor } from "./store/editorStore";

/** Dev builds only: lets e2e tests and the console load and read diagrams. */
export type SchloopyDevHook = {
  /** Validates through the schema loader, then replaces the diagram. Throws if it is invalid. */
  load(json: string | object): void;
  getDiagram(): Diagram;
};

declare global {
  interface Window {
    __schloopy?: SchloopyDevHook;
  }
}

export function installDevHook(): void {
  window.__schloopy = {
    load(json) {
      const result = loadDiagram(typeof json === "string" ? JSON.parse(json) : json);
      if (!result.ok) throw new Error(result.error);
      useEditor.getState().loadDiagram(result.diagram);
    },
    getDiagram: () => useEditor.getState().history.present,
  };
}
