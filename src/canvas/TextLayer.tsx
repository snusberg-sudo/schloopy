import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { create } from "zustand";
import { addText, deleteItems, updateItem } from "../core/commands";
import { screenToWorld, snapToTile, worldToScreen } from "../core/geometry";
import type { TextLabel } from "../core/model";
import { useEditor } from "../store/editorStore";
import { canvasPoint } from "./canvasHost";
import { itemAtTarget } from "./canvasItems";
import { clientToScreen } from "./viewMath";
import "./TextLayer.css";

const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PX = 5;

export const useTextEdit = create<{ editingId: string | null }>()(() => ({ editingId: null }));

export function startTextEdit(id: string): void {
  if (useEditor.getState().mode !== "edit") return;
  if (useTextEdit.getState().editingId === id) return;
  useTextEdit.setState({ editingId: id });
}

export function stopTextEdit(id?: string): void {
  const current = useTextEdit.getState().editingId;
  if (current !== null && (id === undefined || current === id)) {
    useTextEdit.setState({ editingId: null });
  }
}

useEditor.subscribe((state, prev) => {
  const diagramChanged =
    state.history.present.id !== prev.history.present.id || state.loadCount !== prev.loadCount;
  if (diagramChanged || (prev.mode === "edit" && state.mode !== "edit")) {
    stopTextEdit();
  }
});

let lastTextPress: { id: string; time: number; x: number; y: number } | null = null;

/**
 * Records a press (`id` is the text label pressed, or null for anything else) and says whether
 * it completes a double-click on that text label (pointer capture on the canvas can swallow
 * native dblclick on child elements).
 */
export function isTextDoubleClick(
  id: string | null,
  e: { timeStamp: number; clientX: number; clientY: number },
): boolean {
  const last = lastTextPress;
  if (id === null) {
    lastTextPress = null;
    return false;
  }
  const double =
    last !== null &&
    last.id === id &&
    e.timeStamp - last.time < DOUBLE_CLICK_MS &&
    Math.hypot(e.clientX - last.x, e.clientY - last.y) <= DOUBLE_CLICK_PX;
  lastTextPress = double ? null : { id, time: e.timeStamp, x: e.clientX, y: e.clientY };
  return double;
}

/**
 * The text tool in edit mode: clicking empty canvas places a TextLabel at the snapped tile,
 * selects it, and focuses inline editing. Clicking while already editing simply blurs to
 * commit/delete the active label without creating a second one.
 */
export function useTextTool(isPanHeld: () => boolean) {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const editor = useEditor.getState();
      if (e.button !== 0 || isPanHeld() || stop.current) return;
      if (editor.mode !== "edit" || editor.tool !== "text") return;

      // Clicking elsewhere while inline-editing blurs and finishes the current label first.
      if (useTextEdit.getState().editingId !== null) {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        return;
      }

      const hit = itemAtTarget(e.target);
      const tile = snapToTile(screenToWorld(clientToScreen(editor.view, canvasPoint(e))));
      const pointerId = e.pointerId;

      const finish = (commitClick: boolean) => {
        stop.current?.();
        if (!commitClick) return;
        const current = useEditor.getState();
        if (current.mode !== "edit" || current.tool !== "text") return;
        if (hit?.kind === "text") {
          current.select([hit.id]);
          startTextEdit(hit.id);
          return;
        }
        let id = "";
        const done = current.dispatch((d) => {
          const added = addText(d, tile, "");
          id = added.id;
          return added.diagram;
        });
        if (done && id) {
          useEditor.getState().select([id]);
          startTextEdit(id);
        }
      };

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) finish(true);
      };
      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) finish(false);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") finish(false);
      };
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onKey);
      stop.current = () => {
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onKey);
        stop.current = null;
      };
    },
    [isPanHeld],
  );
}

function InlineTextEditor({ label }: { label: TextLabel }) {
  const [draft, setDraft] = useState(label.text);
  const draftRef = useRef(label.text);
  const initialTextRef = useRef(label.text);
  const startDiagramIdRef = useRef(useEditor.getState().history.present.id);
  const startLoadCountRef = useRef(useEditor.getState().loadCount);
  const doneRef = useRef(false);
  const mountedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);

  const commit = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    stopTextEdit(label.id);
    const editor = useEditor.getState();
    if (
      editor.history.present.id !== startDiagramIdRef.current ||
      editor.loadCount !== startLoadCountRef.current
    ) {
      return;
    }
    const trimmed = draftRef.current.trim();
    if (trimmed === "") {
      editor.dispatch((d) => deleteItems(d, [label.id]));
    } else if (trimmed !== initialTextRef.current) {
      editor.dispatch((d) => updateItem(d, label.id, { text: trimmed }));
    }
  }, [label.id]);

  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    stopTextEdit(label.id);
    const editor = useEditor.getState();
    if (
      editor.history.present.id !== startDiagramIdRef.current ||
      editor.loadCount !== startLoadCountRef.current
    ) {
      return;
    }
    if (initialTextRef.current.trim() === "") {
      editor.dispatch((d) => deleteItems(d, [label.id]));
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    const unsub = useEditor.subscribe((state, prev) => {
      if (doneRef.current) return;
      if (
        state.history.present.id !== startDiagramIdRef.current ||
        state.loadCount !== startLoadCountRef.current
      ) {
        doneRef.current = true;
        stopTextEdit(label.id);
        return;
      }
      if (prev.mode === "edit" && state.mode !== "edit") {
        commit();
      }
    });
    return () => {
      unsub();
      mountedRef.current = false;
      // StrictMode-safe fallback: commits/cleans up if unmounted without settling on the same diagram.
      queueMicrotask(() => {
        if (!mountedRef.current && !doneRef.current) {
          commit();
        }
      });
    };
  }, [label.id, commit]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      className="text-label__input"
      data-testid="text-editor"
      aria-label="Text label"
      value={draft}
      style={{ width: `${Math.max(4, draft.length + 1)}ch` }}
      onChange={(e) => {
        draftRef.current = e.target.value;
        setDraft(e.target.value);
      }}
      onKeyDown={onKeyDown}
      onBlur={commit}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}

/** Every free text label on the canvas, above nodes; supports inline editing in edit mode. */
export function TextLayer() {
  const texts = useEditor((s) => s.history.present.texts);
  const mode = useEditor((s) => s.mode);
  const selection = useEditor((s) => s.selection);
  const editingId = useTextEdit((s) => s.editingId);
  const editing = mode === "edit";

  useEffect(() => {
    if (!editing && editingId !== null) stopTextEdit();
  }, [editing, editingId]);

  return (
    <div className="text-layer" data-view={editing ? undefined : ""}>
      {texts.map((t) => {
        const at = worldToScreen({ x: t.tile.x + 0.5, y: t.tile.y + 0.5 });
        const selected = editing && selection.includes(t.id);
        const isEditing = editing && editingId === t.id;
        return (
          <div
            key={t.id}
            className="text-label"
            data-text-id={t.id}
            data-tile={`${t.tile.x},${t.tile.y}`}
            data-size={t.size}
            data-selected={selected ? "true" : undefined}
            data-editing={isEditing ? "true" : undefined}
            style={{ left: at.sx, top: at.sy }}
            onDoubleClick={
              editing
                ? (e) => {
                    e.stopPropagation();
                    startTextEdit(t.id);
                  }
                : undefined
            }
          >
            {isEditing ? <InlineTextEditor label={t} /> : <span className="text-label__content">{t.text}</span>}
          </div>
        );
      })}
    </div>
  );
}
