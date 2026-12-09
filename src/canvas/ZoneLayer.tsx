import { useEffect, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { updateItem } from "../core/commands";
import { worldToScreen } from "../core/geometry";
import type { Zone } from "../core/model";
import { useEditor } from "../store/editorStore";
import { zoneFootprint } from "./canvasItems";
import { FootprintDiamond } from "./FootprintDiamond";
import { hitDiamond } from "./nodePlacement";
import { ARROW_DELTAS } from "./placement";
import { useGesture } from "./useCanvasPointer";
import {
  cancelZoneResize,
  resizeZoneBounds,
  sameZoneBounds,
  startZoneResize,
  useZoneGesture,
  ZONE_CORNERS,
  zoneCornerTile,
  type ZoneBounds,
  type ZoneCorner,
} from "./zoneTool";
import "./ZoneLayer.css";

/** The resize handle's hit button is this many screen px square, whatever the zoom. */
const HANDLE_PX = 14;

const CORNER_LABELS: Record<ZoneCorner, string> = {
  top: "Top corner",
  right: "Right corner",
  bottom: "Bottom corner",
  left: "Left corner",
};

/** Renders all diagram zones beneath connectors as projected parallelograms with top-left labels. */
export function ZoneLayer() {
  const zones = useEditor((s) => s.history.present.zones);
  const mode = useEditor((s) => s.mode);
  const selection = useEditor((s) => s.selection);
  const resize = useZoneGesture((s) => s.resize);
  const editing = mode === "edit";

  return (
    <div className="zone-layer" data-view={editing ? undefined : ""}>
      {zones.map((z) => {
        const bounds: ZoneBounds = resize?.zoneId === z.id ? resize.bounds : { from: z.from, to: z.to };
        const d = hitDiamond(zoneFootprint(bounds));
        const top = worldToScreen(bounds.from);
        const left = worldToScreen({ x: bounds.from.x, y: bounds.to.y });
        const labelPos = { sx: (top.sx + left.sx) / 2, sy: (top.sy + left.sy) / 2 };
        const selected = editing && selection.includes(z.id);

        return (
          <div
            key={z.id}
            className="zone"
            data-zone-id={z.id}
            data-from={`${bounds.from.x},${bounds.from.y}`}
            data-to={`${bounds.to.x},${bounds.to.y}`}
            data-tone={z.tone}
            data-selected={selected ? "true" : undefined}
          >
            <svg
              className="zone__svg"
              aria-hidden="true"
              style={{ left: d.left, top: d.top, width: d.width, height: d.height }}
              viewBox={`0 0 ${d.width} ${d.height}`}
            >
              <polygon className="zone__shape" points={d.points} />
            </svg>
            {z.label ? (
              <div className="zone__label" title={z.label} style={{ left: labelPos.sx, top: labelPos.sy }}>
                {z.label}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Keyboard on a focused zone corner handle: arrow keys step that corner by one tile. */
function onCornerKey(e: ReactKeyboardEvent<HTMLButtonElement>, zone: Zone, corner: ZoneCorner): void {
  if (!(e.key in ARROW_DELTAS) || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault();
  e.stopPropagation();
  const delta = ARROW_DELTAS[e.key];
  const initial: ZoneBounds = { from: zone.from, to: zone.to };
  const current = zoneCornerTile(initial, corner);
  const next = resizeZoneBounds(initial, corner, { x: current.x + delta.x, y: current.y + delta.y });
  if (!sameZoneBounds(initial, next)) {
    useEditor.getState().dispatch((d) => updateItem(d, zone.id, { from: next.from, to: next.to }));
  }
}

/**
 * Construction marks above nodes, edit mode only: the live preview of a zone being drawn,
 * and the 4 corner resize handles of a single selected zone.
 */
export function ZoneMarks() {
  const mode = useEditor((s) => s.mode);
  const selection = useEditor((s) => s.selection);
  const diagramId = useEditor((s) => s.history.present.id);
  const loadCount = useEditor((s) => s.loadCount);
  const zones = useEditor((s) => s.history.present.zones);
  const zoom = useEditor((s) => s.view.zoom);
  const preview = useZoneGesture((s) => s.preview);
  const resize = useZoneGesture((s) => s.resize);
  const gesture = useGesture((s) => s.gesture);

  useEffect(() => {
    if (mode !== "edit") cancelZoneResize();
  }, [mode]);

  useEffect(() => {
    cancelZoneResize();
  }, [diagramId, loadCount]);

  useEffect(() => () => cancelZoneResize(), []);

  if (mode !== "edit") return null;

  const selectedZone =
    selection.length === 1 && gesture?.kind !== "move" ? zones.find((z) => z.id === selection[0]) : undefined;
  const activeBounds: ZoneBounds | null = selectedZone
    ? resize?.zoneId === selectedZone.id
      ? resize.bounds
      : { from: selectedZone.from, to: selectedZone.to }
    : null;

  return (
    <>
      {preview && (
        <FootprintDiamond
          footprint={zoneFootprint(preview)}
          className="footprint-diamond--ghost zone-preview"
          testId="zone-preview"
        />
      )}
      {selectedZone &&
        activeBounds &&
        ZONE_CORNERS.map((corner) => {
          const at = worldToScreen(zoneCornerTile(activeBounds, corner));
          return (
            <button
              key={`${selectedZone.id}:${corner}`}
              type="button"
              className="zone-handle"
              tabIndex={0}
              data-testid="zone-handle"
              data-corner={corner}
              aria-label={`Resize zone ${CORNER_LABELS[corner].toLowerCase()}`}
              style={{
                left: at.sx,
                top: at.sy,
                width: HANDLE_PX,
                height: HANDLE_PX,
                transform: `translate(-50%, -50%) scale(${1 / zoom})`,
              }}
              onPointerDown={(e) => startZoneResize(e, selectedZone.id, corner)}
              onKeyDown={(e) => onCornerKey(e, selectedZone, corner)}
            />
          );
        })}
    </>
  );
}
