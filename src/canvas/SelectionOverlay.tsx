import type { Footprint } from "../core/geometry";
import { useEditor } from "../store/editorStore";
import { canvasItems } from "./canvasItems";
import { hitDiamond } from "./nodePlacement";
import { useGesture } from "./useCanvasPointer";
import "./SelectionOverlay.css";

type DiamondProps = { footprint: Footprint; className: string; testId: string; ok?: boolean };

function Diamond({ footprint, className, ok, testId }: DiamondProps) {
  const d = hitDiamond(footprint);
  return (
    <svg
      className={className}
      data-testid={testId}
      data-ok={ok}
      data-tile={`${footprint.tile.x},${footprint.tile.y}`}
      aria-hidden="true"
      style={{ left: d.left, top: d.top, width: d.width, height: d.height }}
      viewBox={`0 0 ${d.width} ${d.height}`}
    >
      <polygon points={d.points} />
    </svg>
  );
}

/**
 * Canvas construction marks for selecting and moving: the selected footprints, the
 * ghost of a move in progress (accent if it would land, danger if it would be refused)
 * and the marquee. Edit mode only.
 */
export function SelectionOverlay() {
  const mode = useEditor((s) => s.mode);
  const selection = useEditor((s) => s.selection);
  const diagram = useEditor((s) => s.history.present);
  const gesture = useGesture((s) => s.gesture);
  if (mode !== "edit") return null;

  const items = canvasItems(diagram);
  const selected = new Set(selection);
  const moving = gesture?.kind === "move" ? new Set(gesture.ids) : null;
  return (
    <>
      {items
        .filter((i) => selected.has(i.id))
        .map((i) => (
          <Diamond key={i.id} footprint={i.footprint} className="selection-footprint" testId="selection-footprint" />
        ))}
      {gesture?.kind === "move" &&
        items
          .filter((i) => moving?.has(i.id))
          .map((i) => (
            <Diamond
              key={i.id}
              footprint={{
                ...i.footprint,
                tile: { x: i.footprint.tile.x + gesture.delta.x, y: i.footprint.tile.y + gesture.delta.y },
              }}
              className="move-ghost"
              ok={gesture.ok}
              testId="move-ghost"
            />
          ))}
      {gesture?.kind === "marquee" && (
        <svg className="marquee" data-testid="marquee" aria-hidden="true" width="1" height="1">
          <rect
            x={Math.min(gesture.from.sx, gesture.to.sx)}
            y={Math.min(gesture.from.sy, gesture.to.sy)}
            width={Math.abs(gesture.to.sx - gesture.from.sx)}
            height={Math.abs(gesture.to.sy - gesture.from.sy)}
          />
        </svg>
      )}
    </>
  );
}
