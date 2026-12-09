import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { create } from "zustand";
import { addConnector, addWaypoint, moveWaypoint, nodeFootprint } from "../core/commands";
import { screenToWorld, snapToTile, worldToScreen, type ScreenPoint, type Tile } from "../core/geometry";
import type { Connector, Diagram } from "../core/model";
import { routeConnector } from "../core/routing";
import { diagramCommandCtx } from "../icons/myIcons";
import { useEditor } from "../store/editorStore";
import { canvasPoint } from "./canvasHost";
import { itemAtTarget } from "./canvasItems";
import { clientToScreen } from "./viewMath";

/** Client px the pointer must travel before pressing a handle becomes a drag. */
const DRAG_THRESHOLD = 3;
/** Two presses on one connector this close in time and place are a double-click. */
const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PX = 5;

/** The connect drag in progress (canvas px), for the preview. `target` is the node the pointer is over, if it would take a connector. */
export type ConnectGesture = { from: string; pointer: ScreenPoint; target: string | null };
/** A waypoint being dragged: where it would land. */
export type WaypointDrag = { connectorId: string; index: number; tile: Tile };

export const useConnectorGesture = create<{ connect: ConnectGesture | null; waypoint: WaypointDrag | null }>()(() => ({
  connect: null,
  waypoint: null,
}));

/** The world-space route of a connector (through `waypoints`, which default to its own), or null if a node is missing. */
export function connectorRoute(d: Diagram, c: Connector, waypoints: Tile[] = c.waypoints): Tile[] | null {
  const from = d.nodes.find((n) => n.id === c.from.nodeId);
  const to = d.nodes.find((n) => n.id === c.to.nodeId);
  if (!from || !to) return null;
  const ctx = diagramCommandCtx(d);
  return routeConnector(nodeFootprint(from, ctx), nodeFootprint(to, ctx), waypoints);
}

/** The screen position of a node's footprint centre, or null if the node is missing. */
export function nodeCentre(d: Diagram, nodeId: string): ScreenPoint | null {
  const n = d.nodes.find((x) => x.id === nodeId);
  if (!n) return null;
  const f = nodeFootprint(n, diagramCommandCtx(d));
  return worldToScreen({ x: f.tile.x + f.size.w / 2, y: f.tile.y + f.size.h / 2 });
}

/** The node whose footprint covers the world point `w`, if any. */
export function nodeAtWorld(d: Diagram, w: Tile): string | null {
  const ctx = diagramCommandCtx(d);
  const hit = d.nodes.find((n) => {
    const f = nodeFootprint(n, ctx);
    return w.x >= f.tile.x && w.x < f.tile.x + f.size.w && w.y >= f.tile.y && w.y < f.tile.y + f.size.h;
  });
  return hit?.id ?? null;
}

/** The tile under a pointer event. */
function tileUnder(e: { clientX: number; clientY: number }): Tile {
  return snapToTile(screenToWorld(clientToScreen(useEditor.getState().view, canvasPoint(e))));
}

/**
 * Follows one pointer on the window until it ends. `end` gets the final event, or null when the
 * pointer was cancelled or Escape was pressed. Returns the function that stops it early.
 */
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
 * The connect tool in edit mode: press on a node, drag, release on another node to add a connector
 * (one undo step) and select it. Releasing anywhere else, or Escape, adds nothing. Returns the
 * canvas's pointerdown handler; `isPanHeld` says whether Space is down (then the Viewport pans).
 */
export function useConnectTool(isPanHeld: () => boolean) {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const editor = useEditor.getState();
      if (e.button !== 0 || isPanHeld() || stop.current) return;
      if (editor.mode !== "edit" || editor.tool !== "connect") return;
      const source = itemAtTarget(e.target);
      if (source?.kind !== "node") return;

      e.currentTarget.setPointerCapture(e.pointerId);
      const startDiagramId = editor.history.present.id;
      const startLoadCount = editor.loadCount;
      const start = { x: e.clientX, y: e.clientY };
      let dragging = false;

      /** The pointer on the canvas, and the node (other than the source) it is over. */
      const read = (ev: PointerEvent) => {
        const pointer = clientToScreen(useEditor.getState().view, canvasPoint(ev));
        const over = nodeAtWorld(useEditor.getState().history.present, screenToWorld(pointer));
        return { pointer, target: over !== source.id ? over : null };
      };

      const end = (ev: PointerEvent | null) => {
        const state = useEditor.getState();
        const canCommit =
          ev !== null &&
          dragging &&
          state.mode === "edit" &&
          state.history.present.id === startDiagramId &&
          state.loadCount === startLoadCount;
        const target = canCommit ? read(ev).target : null;
        stop.current?.();
        if (!target) return;
        let id = "";
        const done = useEditor.getState().dispatch((d) => {
          const added = addConnector(d, source.id, target);
          id = added?.id ?? "";
          return added?.diagram ?? null;
        });
        if (done) useEditor.getState().select([id]);
      };

      const untrack = trackPointer(
        e.pointerId,
        (ev) => {
          if (!dragging) {
            if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return;
            dragging = true;
            useEditor.getState().setInteracting(true);
          }
          useConnectorGesture.setState({ connect: { from: source.id, ...read(ev) } });
        },
        end,
      );
      stop.current = () => {
        untrack();
        stop.current = null;
        useConnectorGesture.setState({ connect: null });
        if (dragging) useEditor.getState().setInteracting(false);
      };
    },
    [isPanHeld],
  );
}

let stopWaypointDrag: (() => void) | null = null;

/** Cancels any active waypoint handle drag and removes its window listeners. */
export function cancelWaypointDrag(): void {
  stopWaypointDrag?.();
}

/**
 * Drag a waypoint handle to another tile: the route follows live, and one undo step commits on
 * release. Escape cancels. Call from the handle's pointerdown.
 */
export function startWaypointDrag(e: ReactPointerEvent<HTMLElement>, connectorId: string, index: number): void {
  const editor = useEditor.getState();
  if (e.button !== 0 || stopWaypointDrag || editor.mode !== "edit") return;
  e.stopPropagation();
  e.currentTarget.focus();
  e.currentTarget.setPointerCapture(e.pointerId);
  const startDiagramId = editor.history.present.id;
  const startLoadCount = editor.loadCount;
  const start = { x: e.clientX, y: e.clientY };
  let dragging = false;
  let tile: Tile | null = null;

  const end = (ev: PointerEvent | null) => {
    const state = useEditor.getState();
    const canCommit =
      ev !== null &&
      dragging &&
      state.mode === "edit" &&
      state.history.present.id === startDiagramId &&
      state.loadCount === startLoadCount;
    const landed = canCommit ? tile : null;
    stopWaypointDrag?.();
    if (landed) useEditor.getState().dispatch((d) => moveWaypoint(d, connectorId, index, landed));
  };
  const untrack = trackPointer(
    e.pointerId,
    (ev) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return;
        dragging = true;
        useEditor.getState().setInteracting(true);
      }
      tile = tileUnder(ev);
      const prev = useConnectorGesture.getState().waypoint;
      if (prev && prev.tile.x === tile.x && prev.tile.y === tile.y) return;
      useConnectorGesture.setState({ waypoint: { connectorId, index, tile } });
    },
    end,
  );
  stopWaypointDrag = () => {
    untrack();
    stopWaypointDrag = null;
    useConnectorGesture.setState({ waypoint: null });
    if (dragging) useEditor.getState().setInteracting(false);
  };
}

let lastConnectorPress: { id: string; time: number; x: number; y: number } | null = null;

/**
 * Records a press (`id` is the connector pressed, or null for anything else) and says whether it
 * completes a double-click on that connector. A press elsewhere breaks the pair.
 * (The pointer is captured by the canvas, so the browser's own dblclick would not reach the path.)
 */
export function isConnectorDoubleClick(
  id: string | null,
  e: { timeStamp: number; clientX: number; clientY: number },
): boolean {
  const last = lastConnectorPress;
  if (id === null) {
    lastConnectorPress = null;
    return false;
  }
  const double =
    last !== null &&
    last.id === id &&
    e.timeStamp - last.time < DOUBLE_CLICK_MS &&
    Math.hypot(e.clientX - last.x, e.clientY - last.y) <= DOUBLE_CLICK_PX;
  lastConnectorPress = double ? null : { id, time: e.timeStamp, x: e.clientX, y: e.clientY };
  return double;
}

/** Adds a waypoint to the connector at the tile under the pointer (one undo step). */
export function addWaypointAtPointer(connectorId: string, e: { clientX: number; clientY: number }): void {
  const tile = tileUnder(e);
  useEditor.getState().dispatch((d, c) => addWaypoint(d, c, connectorId, tile));
}
