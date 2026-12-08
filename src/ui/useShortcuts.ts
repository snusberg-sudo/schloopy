import { useEffect } from "react";
import { deleteItems, duplicateItems, moveItems } from "../core/commands";
import type { Tile } from "../core/geometry";
import { useEditor, type Tool } from "../store/editorStore";
import { inTextEntry } from "./textEntry";

const TOOL_KEYS: Record<string, Tool> = { v: "select", c: "connect", z: "zone", t: "text" };

/** One tile per press, along the tile axes (+x runs down-right, +y down-left). */
const NUDGE: Record<string, Tile> = {
  ArrowRight: { x: 1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowDown: { x: 0, y: 1 },
  ArrowUp: { x: 0, y: -1 },
};

/**
 * Editor keyboard shortcuts. Nothing fires while focus is in a text field (`inTextEntry`), so
 * Backspace, Cmd+A, arrows and Cmd+Z keep editing the text. Only keys that are handled are
 * preventDefault-ed. In view mode only Escape works; during a drag only Escape and the
 * non-model keys do (the drag captured its ids and diagram at pointerdown).
 */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || inTextEntry(e.target)) return;
      const s = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (e.key === "Escape") {
        // While a drag is live, useCanvasPointer owns Escape (it cancels the drag).
        if (s.interacting) return;
        s.clearSelection();
        s.setTool("select");
        return;
      }
      if (s.mode !== "edit") return;

      const handled = (): void => e.preventDefault();

      if (mod && !e.altKey) {
        if (key === "a" && !e.shiftKey) {
          handled();
          const d = s.history.present;
          s.select([...d.nodes, ...d.zones, ...d.texts].map((i) => i.id));
        } else if (key === "z" || (key === "y" && e.ctrlKey && !e.shiftKey)) {
          handled();
          if (s.interacting) return;
          if (key === "z" && !e.shiftKey) s.undo();
          else s.redo();
        } else if (key === "d" && !e.shiftKey) {
          handled();
          if (s.interacting || e.repeat) return;
          let copies: string[] = [];
          s.dispatch((d, ctx) => {
            const dup = duplicateItems(d, ctx, s.selection);
            copies = dup.ids;
            return dup.diagram;
          });
          if (copies.length > 0) s.select(copies);
        }
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === "Delete" || e.key === "Backspace") {
        handled();
        if (s.interacting || s.selection.length === 0) return;
        s.dispatch((d) => deleteItems(d, s.selection));
        s.clearSelection();
      } else if (e.key in NUDGE && !e.shiftKey && s.selection.length > 0) {
        handled();
        if (s.interacting) return;
        const delta = NUDGE[e.key];
        s.dispatch((d, ctx) => moveItems(d, ctx, s.selection, delta));
      } else if (key in TOOL_KEYS) {
        handled();
        s.setTool(TOOL_KEYS[key]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
