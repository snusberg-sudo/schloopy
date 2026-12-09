import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { create } from "zustand";
import { moveItems } from "../core/commands";
import type { ScreenPoint, Tile } from "../core/geometry";
import { diagramCommandCtx } from "../icons/myIcons";
import { useEditor } from "../store/editorStore";
import { itemAtTarget, itemsInRect } from "./canvasItems";
import { addWaypointAtPointer, isConnectorDoubleClick } from "./connectorTool";
import { moveDelta } from "./placement";
import { isTextDoubleClick, startTextEdit } from "./TextLayer";
import { clientToScreen } from "./viewMath";

/** Client px the pointer must travel before a press becomes a drag. */
export const DRAG_THRESHOLD = 3;

/** The drag in progress, for the overlay to draw. Nothing until the threshold is crossed. */
export type Gesture =
  | { kind: "move"; ids: string[]; delta: Tile; ok: boolean }
  | { kind: "marquee"; from: ScreenPoint; to: ScreenPoint };

export const useGesture = create<{ gesture: Gesture | null }>()(() => ({ gesture: null }));
const setGesture = (gesture: Gesture | null) => useGesture.setState({ gesture });

const sameTile = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

/** Whether moving `ids` by `delta` would be accepted: the commit's own refusal rule. */
const canMove = (ids: string[], delta: Tile): boolean => {
  const diagram = useEditor.getState().history.present;
  return moveItems(diagram, diagramCommandCtx(diagram), ids, delta) !== null;
};

/**
 * Pointer handling for the select tool in edit mode: click, shift-click, marquee and drag-move.
 * Returns the canvas's pointerdown handler. `isPanHeld` says whether Space is down (then the
 * Viewport pans and this does nothing). Moves and releases are tracked on the window, so a
 * drag survives leaving the canvas.
 */
export function useCanvasPointer(isPanHeld: () => boolean) {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const editor = useEditor.getState();
      if (e.button !== 0 || isPanHeld() || stop.current) return;
      if (editor.mode !== "edit" || editor.tool !== "select") return;

      const view = editor.view;
      const rect = e.currentTarget.getBoundingClientRect();
      const local = (ev: { clientX: number; clientY: number }) => ({ x: ev.clientX - rect.left, y: ev.clientY - rect.top });
      const startClient = { x: e.clientX, y: e.clientY };
      const startLocal = local(e);
      const additive = e.shiftKey;
      const item = itemAtTarget(e.target);
      // Pressing a connector twice adds a waypoint under the pointer; the connector is already selected.
      const connectorId = item?.kind === "connector" && !additive ? item.id : null;
      if (isConnectorDoubleClick(connectorId, e) && connectorId) {
        addWaypointAtPointer(connectorId, e);
        return;
      }
      // Pressing a text label twice enters inline editing on release (after mousedown has settled focus).
      const textId = item?.kind === "text" && !additive ? item.id : null;
      if (isTextDoubleClick(textId, e) && textId) {
        editor.select([textId]);
        const pointerId = e.pointerId;
        const onUp = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;
          cleanup();
          startTextEdit(textId);
        };
        const onCancel = (ev: PointerEvent) => {
          if (ev.pointerId === pointerId) cleanup();
        };
        const cleanup = () => {
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onCancel);
          stop.current = null;
        };
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onCancel);
        stop.current = cleanup;
        return;
      }

      let ids: string[] = [];
      if (item) {
        const selected = editor.selection.includes(item.id);
        if (additive && selected) {
          // Shift-click on a selected item removes it; there is nothing to drag.
          editor.select(editor.selection.filter((id) => id !== item.id));
          return;
        }
        if (additive) editor.select([item.id], true);
        else if (!selected) editor.select([item.id]);
        ids = useEditor.getState().selection;
      }

      e.currentTarget.setPointerCapture(e.pointerId);

      let dragging = false;
      const travelled = (ev: PointerEvent) => Math.hypot(ev.clientX - startClient.x, ev.clientY - startClient.y);

      const update = (ev: PointerEvent) => {
        // A connector is only clicked: dragging from it does nothing.
        if (item?.kind === "connector") return;
        if (!dragging) {
          if (travelled(ev) < DRAG_THRESHOLD) return;
          dragging = true;
          useEditor.getState().setInteracting(true);
        }
        if (item) {
          const delta = moveDelta(view, startLocal, local(ev));
          const prev = useGesture.getState().gesture;
          const ok = canMove(ids, delta);
          if (prev?.kind === "move" && sameTile(prev.delta, delta) && prev.ok === ok) return;
          setGesture({ kind: "move", ids, delta, ok });
        } else {
          setGesture({ kind: "marquee", from: clientToScreen(view, startLocal), to: clientToScreen(view, local(ev)) });
        }
      };

      const finish = (ev: PointerEvent | null) => {
        stop.current?.();
        if (!ev) return;
        const { dispatch, select, clearSelection } = useEditor.getState();
        if (!dragging) {
          // A click. On an item of a group it narrows the selection to that item; on empty canvas it clears.
          if (item && !additive) select([item.id]);
          else if (!item && !additive) clearSelection();
          return;
        }
        if (item) {
          const delta = moveDelta(view, startLocal, local(ev));
          dispatch((d, ctx) => moveItems(d, ctx, ids, delta));
        } else {
          const a = clientToScreen(view, startLocal);
          const b = clientToScreen(view, local(ev));
          const found = itemsInRect(useEditor.getState().history.present, {
            left: Math.min(a.sx, b.sx),
            right: Math.max(a.sx, b.sx),
            top: Math.min(a.sy, b.sy),
            bottom: Math.max(a.sy, b.sy),
          });
          select(found, additive);
        }
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId === e.pointerId) update(ev);
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId === e.pointerId) finish(ev);
      };
      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId === e.pointerId) finish(null);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") finish(null);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onKey);
      stop.current = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onKey);
        stop.current = null;
        setGesture(null);
        if (dragging) useEditor.getState().setInteracting(false);
      };
    },
    [isPanHeld],
  );
}
