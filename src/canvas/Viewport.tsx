import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useEditor } from "../store/editorStore";
import { setCanvasHost } from "./canvasHost";
import { ConnectorMarks } from "./ConnectorLayer";
import { useConnectTool } from "./connectorTool";
import { DropGhost, iconDropHandlers } from "./DropGhost";
import { GridLayer } from "./GridLayer";
import { SelectionOverlay } from "./SelectionOverlay";
import { useTextTool } from "./TextLayer";
import { useCanvasPointer } from "./useCanvasPointer";
import { zoomAt } from "./viewMath";
import { ZoneMarks } from "./ZoneLayer";
import { useZoneTool } from "./zoneTool";
import "./Viewport.css";

/** Zoom factor per wheel notch; deltaY < 0 zooms in, > 0 zooms out. */
const WHEEL_FACTOR = 1.1;
/** `interacting` is cleared this long after the last wheel event. */
const WHEEL_IDLE_MS = 150;

type PanDrag = { pointerId: number; startX: number; startY: number; panX: number; panY: number };

/** Elements that use Space themselves: typing, menu navigation, or activating a focused control. */
const SPACE_OWNERS =
  "button, a[href], [role='button'], [role='menu'], summary, select, input, textarea, [contenteditable]:not([contenteditable='false'])";

const ownsSpace = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.closest(SPACE_OWNERS) !== null);

const hasModalDialog = (): boolean =>
  document.querySelector('[role="dialog"][aria-modal="true"]') !== null;

/** The full-bleed canvas: pan (space+drag or middle-drag), wheel zoom around the cursor, and the grid. */
export function Viewport({ children }: { children?: ReactNode }) {
  const view = useEditor((s) => s.view);
  const mode = useEditor((s) => s.mode);
  const tool = useEditor((s) => s.tool);
  const setView = useEditor((s) => s.setView);
  const setInteracting = useEditor((s) => s.setInteracting);

  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<PanDrag | null>(null);
  const wheelTimer = useRef<number | undefined>(undefined);
  const [spaceDown, setSpaceDown] = useState(false);
  const [panning, setPanning] = useState(false);
  const spaceRef = useRef(false);

  // Space held = pan mode. Ignored while typing or on a focused control; prevented so the page doesn't scroll.
  useEffect(() => {
    const setSpace = (down: boolean) => {
      spaceRef.current = down;
      setSpaceDown(down);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || ownsSpace(e.target) || hasModalDialog()) return;
      e.preventDefault();
      setSpace(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpace(false);
    };
    const onBlur = () => setSpace(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    setCanvasHost(ref.current);
    return () => setCanvasHost(null);
  }, []);

  // Wheel zoom needs preventDefault, so it is a native non-passive listener.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.deltaY === 0) return;
      const rect = el.getBoundingClientRect();
      const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const factor = e.deltaY < 0 ? WHEEL_FACTOR : 1 / WHEEL_FACTOR;
      const { view: current, setView: apply, setInteracting: interact } = useEditor.getState();
      apply(zoomAt(current, cursor, factor));
      interact(true);
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => {
        wheelTimer.current = undefined;
        if (!drag.current) useEditor.getState().setInteracting(false);
      }, WHEEL_IDLE_MS);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      window.clearTimeout(wheelTimer.current);
    };
  }, []);

  const selectDown = useCanvasPointer(() => spaceRef.current);
  const connectDown = useConnectTool(() => spaceRef.current);
  const zoneDown = useZoneTool(() => spaceRef.current);
  const textDown = useTextTool(() => spaceRef.current);

  const endPan = () => {
    if (!drag.current) return;
    drag.current = null;
    setPanning(false);
    if (wheelTimer.current === undefined) setInteracting(false);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const middle = e.button === 1;
    if (drag.current) return;
    if (!(middle || (e.button === 0 && spaceRef.current))) {
      // Each handler checks the active tool, so only one acts.
      selectDown(e);
      connectDown(e);
      zoneDown(e);
      textDown(e);
      return;
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX: view.panX,
      panY: view.panY,
    };
    setPanning(true);
    setInteracting(true);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const { view: current } = useEditor.getState();
    setView({ ...current, panX: d.panX + e.clientX - d.startX, panY: d.panY + e.clientY - d.startY });
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === e.pointerId) endPan();
  };

  const cursor = panning ? "grabbing" : spaceDown ? "grab" : undefined;

  return (
    <div
      ref={ref}
      className="viewport"
      data-testid="canvas"
      data-cursor={cursor}
      data-tool={mode === "edit" ? tool : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      {...iconDropHandlers}
      onMouseDown={(e) => {
        // Stops middle-click autoscroll.
        if (e.button === 1) e.preventDefault();
      }}
    >
      <GridLayer />
      <div
        className="viewport__world"
        data-testid="world"
        data-zoom={view.zoom}
        data-pan={`${view.panX},${view.panY}`}
        style={{ transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})` }}
      >
        {children}
        <SelectionOverlay />
        <ConnectorMarks />
        <ZoneMarks />
        <DropGhost />
      </div>
    </div>
  );
}
