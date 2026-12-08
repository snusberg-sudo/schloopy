import { useEffect } from "react";
import { useEditor } from "../store/editorStore";

const TEXT_ENTRY = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

const inTextEntry = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.closest(TEXT_ENTRY) !== null);

/** Cmd/Ctrl+Z undoes, Shift+Cmd/Ctrl+Z redoes; edit mode only, and never while typing. */
export function useUndoKeys(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") return;
      if (inTextEntry(e.target) || useEditor.getState().mode !== "edit") return;
      e.preventDefault();
      const { undo, redo } = useEditor.getState();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
