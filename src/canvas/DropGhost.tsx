import type { DragEvent } from "react";
import { addNode } from "../core/commands";
import { footprintOf } from "../icons/registry";
import { useEditor } from "../store/editorStore";
import "./DropGhost.css";
import { ICON_DRAG_TYPE, useIconDrag } from "./iconDrag";
import { hitDiamond } from "./nodePlacement";
import { placeIconAt } from "./placeIcon";
import { dropTile } from "./placement";

const local = (e: DragEvent<HTMLElement>) => {
  const rect = e.currentTarget.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
};

const accepts = (e: DragEvent<HTMLElement>) =>
  useEditor.getState().mode === "edit" && e.dataTransfer.types.includes(ICON_DRAG_TYPE);

function track(e: DragEvent<HTMLElement>) {
  if (!accepts(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  const { iconId, hover } = useIconDrag.getState();
  if (iconId) hover(dropTile(useEditor.getState().view, local(e), footprintOf(iconId)));
}

/**
 * Drag handlers for the canvas element: they track a library icon over it and drop it.
 * Nothing is accepted in View mode.
 */
export const iconDropHandlers = {
  onDragEnter: track,
  onDragOver: track,
  onDragLeave(e: DragEvent<HTMLElement>) {
    const next = e.relatedTarget;
    if (next instanceof Node && e.currentTarget.contains(next)) return;
    useIconDrag.getState().hover(null);
  },
  onDrop(e: DragEvent<HTMLElement>) {
    if (!accepts(e)) return;
    e.preventDefault();
    const iconId = e.dataTransfer.getData(ICON_DRAG_TYPE) || useIconDrag.getState().iconId;
    useIconDrag.getState().end();
    if (iconId) placeIconAt(iconId, dropTile(useEditor.getState().view, local(e), footprintOf(iconId)));
  },
};

/** The footprint diamond under a dragged library icon: accent when it would land, danger when it would overlap. */
export function DropGhost() {
  const iconId = useIconDrag((s) => s.iconId);
  const tile = useIconDrag((s) => s.tile);
  const mode = useEditor((s) => s.mode);
  const diagram = useEditor((s) => s.history.present);
  if (!iconId || !tile || mode !== "edit") return null;

  const size = footprintOf(iconId);
  const diamond = hitDiamond({ tile, size });
  // The same refusal rule as the drop itself.
  const fits = addNode(diagram, { footprintOf }, { iconId, tile }) !== null;
  return (
    <svg
      className="drop-ghost"
      data-testid="drop-ghost"
      data-ok={fits}
      data-tile={`${tile.x},${tile.y}`}
      aria-hidden="true"
      style={{ left: diamond.left, top: diamond.top, width: diamond.width, height: diamond.height }}
      viewBox={`0 0 ${diamond.width} ${diamond.height}`}
    >
      <polygon points={diamond.points} />
    </svg>
  );
}
