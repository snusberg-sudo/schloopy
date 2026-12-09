import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { create } from "zustand";
import { addZone, updateItem } from "../core/commands";
import { screenToWorld, type Tile } from "../core/geometry";
import { useEditor } from "../store/editorStore";
import { canvasPoint } from "./canvasHost";
import { clientToScreen } from "./viewMath";

/** Client px the pointer must travel before a press becomes a drag. */
const DRAG_THRESHOLD = 3;

/** Half-open integer tile bounds for a zone: width = to.x - from.x >= 1, height = to.y - from.y >= 1. */
export type ZoneBounds = { from: Tile; to: Tile };

/** The four projected corners of a zone (matching footprintCorners order). */
export type ZoneCorner = "top" | "right" | "bottom" | "left";

export const ZONE_CORNERS: readonly ZoneCorner[] = ["top", "right", "bottom", "left"];

export type ZoneResize = { zoneId: string; corner: ZoneCorner; bounds: ZoneBounds };

export const useZoneGesture = create<{ preview: ZoneBounds | null; resize: ZoneResize | null }>()(() => ({
  preview: null,
  resize: null,
}));

/** Snaps a fractional world point to the nearest integer grid vertex (avoiding -0). */
export function snapVertex(world: Tile): Tile {
  return { x: Math.round(world.x) || 0, y: Math.round(world.y) || 0 };
}

/**
 * Normalizes two tile vertices into half-open zone bounds with a minimum 1x1 size.
 * If both vertices coincide on an axis, `to` expands by +1 on that axis.
 */
export function normalizeZoneBounds(a: Tile, b: Tile): ZoneBounds {
  const minX = Math.min(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxX = Math.max(a.x, b.x);
  const maxY = Math.max(a.y, b.y);
  return {
    from: { x: minX, y: minY },
    to: { x: maxX === minX ? minX + 1 : maxX, y: maxY === minY ? minY + 1 : maxY },
  };
}

/** Tile vertex of a given zone corner. */
export function zoneCornerTile(bounds: ZoneBounds, corner: ZoneCorner): Tile {
  switch (corner) {
    case "top":
      return { x: bounds.from.x, y: bounds.from.y };
    case "right":
      return { x: bounds.to.x, y: bounds.from.y };
    case "bottom":
      return { x: bounds.to.x, y: bounds.to.y };
    case "left":
      return { x: bounds.from.x, y: bounds.to.y };
  }
}

/**
 * Moves one corner of `bounds` to `vertex`, keeping the opposite anchor corner fixed
 * and clamping so the dragged corner stays at least 1 tile from the anchor on each axis.
 */
export function resizeZoneBounds(bounds: ZoneBounds, corner: ZoneCorner, vertex: Tile): ZoneBounds {
  const { from, to } = bounds;
  switch (corner) {
    case "top":
      return {
        from: { x: Math.min(vertex.x, to.x - 1), y: Math.min(vertex.y, to.y - 1) },
        to,
      };
    case "right":
      return {
        from: { x: from.x, y: Math.min(vertex.y, to.y - 1) },
        to: { x: Math.max(vertex.x, from.x + 1), y: to.y },
      };
    case "bottom":
      return {
        from,
        to: { x: Math.max(vertex.x, from.x + 1), y: Math.max(vertex.y, from.y + 1) },
      };
    case "left":
      return {
        from: { x: Math.min(vertex.x, to.x - 1), y: from.y },
        to: { x: to.x, y: Math.max(vertex.y, from.y + 1) },
      };
  }
}

export function sameZoneBounds(a: ZoneBounds, b: ZoneBounds): boolean {
  return a.from.x === b.from.x && a.from.y === b.from.y && a.to.x === b.to.x && a.to.y === b.to.y;
}

function vertexUnder(e: { clientX: number; clientY: number }): Tile {
  return snapVertex(screenToWorld(clientToScreen(useEditor.getState().view, canvasPoint(e))));
}

function trackPointer(
  pointerId: number,
  onMove: (ev: PointerEvent) => void,
  onEnd: (ev: PointerEvent | null) => void,
): () => void {
  const move = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) onMove(ev);
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) onEnd(ev);
  };
  const cancel = (ev: PointerEvent) => {
    if (ev.pointerId === pointerId) onEnd(null);
  };
  const key = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") onEnd(null);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key);
  return () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key);
  };
}

/**
 * The zone tool in edit mode: press and drag to draw a tile-snapped parallelogram (min 1x1),
 * showing a live preview and committing one undoable `addZone` on release. Escape cancels.
 */
export function useZoneTool(isPanHeld: () => boolean) {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const editor = useEditor.getState();
      if (e.button !== 0 || isPanHeld() || stop.current) return;
      if (editor.mode !== "edit" || editor.tool !== "zone") return;

      e.currentTarget.setPointerCapture(e.pointerId);
      const startDiagramId = editor.history.present.id;
      const startLoadCount = editor.loadCount;
      const startClient = { x: e.clientX, y: e.clientY };
      const anchor = vertexUnder(e);
      let dragging = false;

      const end = (ev: PointerEvent | null) => {
        const state = useEditor.getState();
        const canCommit =
          ev !== null &&
          dragging &&
          state.mode === "edit" &&
          state.history.present.id === startDiagramId &&
          state.loadCount === startLoadCount;
        const bounds = canCommit ? normalizeZoneBounds(anchor, vertexUnder(ev)) : null;
        stop.current?.();
        if (!bounds) return;
        let id = "";
        const done = useEditor.getState().dispatch((d) => {
          const added = addZone(d, bounds.from, bounds.to);
          id = added.id;
          return added.diagram;
        });
        if (done && id) useEditor.getState().select([id]);
      };

      const untrack = trackPointer(
        e.pointerId,
        (ev) => {
          if (!dragging) {
            if (Math.hypot(ev.clientX - startClient.x, ev.clientY - startClient.y) < DRAG_THRESHOLD) return;
            dragging = true;
            useEditor.getState().setInteracting(true);
          }
          const next = normalizeZoneBounds(anchor, vertexUnder(ev));
          const prev = useZoneGesture.getState().preview;
          if (prev && sameZoneBounds(prev, next)) return;
          useZoneGesture.setState({ preview: next });
        },
        end,
      );

      stop.current = () => {
        untrack();
        stop.current = null;
        useZoneGesture.setState({ preview: null });
        if (dragging) useEditor.getState().setInteracting(false);
      };
    },
    [isPanHeld],
  );
}

let stopZoneResize: (() => void) | null = null;

/** Cancels any active zone corner resize drag and removes its window listeners. */
export function cancelZoneResize(): void {
  stopZoneResize?.();
}

/**
 * Drags one corner handle of a selected zone to resize it live; commits one `updateItem` undo step
 * on release if bounds changed. Works regardless of active tool once the zone is selected.
 */
export function startZoneResize(e: ReactPointerEvent<HTMLElement>, zoneId: string, corner: ZoneCorner): void {
  const editor = useEditor.getState();
  if (e.button !== 0 || stopZoneResize || editor.mode !== "edit") return;
  const zone = editor.history.present.zones.find((z) => z.id === zoneId);
  if (!zone) return;

  e.stopPropagation();
  e.currentTarget.focus();
  e.currentTarget.setPointerCapture(e.pointerId);
  const startDiagramId = editor.history.present.id;
  const startLoadCount = editor.loadCount;
  const startClient = { x: e.clientX, y: e.clientY };
  const initial: ZoneBounds = { from: zone.from, to: zone.to };
  let dragging = false;
  let latest: ZoneBounds = initial;

  const end = (ev: PointerEvent | null) => {
    const state = useEditor.getState();
    const canCommit =
      ev !== null &&
      dragging &&
      state.mode === "edit" &&
      state.history.present.id === startDiagramId &&
      state.loadCount === startLoadCount;
    const finalBounds = canCommit ? resizeZoneBounds(initial, corner, vertexUnder(ev)) : null;
    stopZoneResize?.();
    if (finalBounds && !sameZoneBounds(initial, finalBounds)) {
      useEditor.getState().dispatch((d) => updateItem(d, zoneId, { from: finalBounds.from, to: finalBounds.to }));
    }
  };

  const untrack = trackPointer(
    e.pointerId,
    (ev) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - startClient.x, ev.clientY - startClient.y) < DRAG_THRESHOLD) return;
        dragging = true;
        useEditor.getState().setInteracting(true);
      }
      const next = resizeZoneBounds(initial, corner, vertexUnder(ev));
      if (sameZoneBounds(latest, next) && useZoneGesture.getState().resize !== null) return;
      latest = next;
      useZoneGesture.setState({ resize: { zoneId, corner, bounds: next } });
    },
    end,
  );

  stopZoneResize = () => {
    untrack();
    stopZoneResize = null;
    useZoneGesture.setState({ resize: null });
    if (dragging) useEditor.getState().setInteracting(false);
  };
}
