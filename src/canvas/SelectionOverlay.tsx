import { useMemo, useSyncExternalStore } from "react";
import { getIconsVersion, subscribeIcons } from "../icons/registry";
import { useEditor } from "../store/editorStore";
import { canvasItemsForIds, zoneFootprint } from "./canvasItems";
import { FootprintDiamond } from "./FootprintDiamond";
import { useGesture } from "./useCanvasPointer";
import { useZoneGesture } from "./zoneTool";
import "./SelectionOverlay.css";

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
  const resize = useZoneGesture((s) => s.resize);
  const iconsVersion = useSyncExternalStore(subscribeIcons, getIconsVersion);

  const selectedItems = useMemo(() => {
    void iconsVersion;
    if (mode !== "edit" || selection.length === 0) return [];
    return canvasItemsForIds(diagram, new Set(selection));
  }, [mode, diagram, selection, iconsVersion]);

  const movingItems = useMemo(() => {
    void iconsVersion;
    if (mode !== "edit" || gesture?.kind !== "move" || gesture.ids.length === 0) return [];
    return canvasItemsForIds(diagram, new Set(gesture.ids));
  }, [mode, diagram, gesture, iconsVersion]);

  if (mode !== "edit") return null;

  return (
    <>
      {selectedItems.map((i) => {
        const footprint = resize && resize.zoneId === i.id ? zoneFootprint(resize.bounds) : i.footprint;
        return (
          <FootprintDiamond
            key={i.id}
            footprint={footprint}
            className="selection-footprint"
            testId="selection-footprint"
          />
        );
      })}
      {gesture?.kind === "move" &&
        movingItems.map((i) => (
          <FootprintDiamond
            key={i.id}
            footprint={{
              ...i.footprint,
              tile: { x: i.footprint.tile.x + gesture.delta.x, y: i.footprint.tile.y + gesture.delta.y },
            }}
            className="footprint-diamond--ghost move-ghost"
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
