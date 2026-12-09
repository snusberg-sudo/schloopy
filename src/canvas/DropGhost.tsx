import type { DragEvent } from "react";
import { addNode } from "../core/commands";
import { diagramCommandCtx, diagramFootprintOf } from "../icons/myIcons";
import { useEditor } from "../store/editorStore";
import { FootprintDiamond } from "./FootprintDiamond";
import { ICON_DRAG_TYPE, useIconDrag } from "./iconDrag";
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
  if (iconId) {
    const { view, history } = useEditor.getState();
    hover(dropTile(view, local(e), diagramFootprintOf(history.present, iconId)));
  }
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
    if (iconId) {
      const { view, history } = useEditor.getState();
      placeIconAt(iconId, dropTile(view, local(e), diagramFootprintOf(history.present, iconId)));
    }
  },
};

/** The footprint diamond under a dragged library icon: accent when it would land, danger when it would overlap. */
export function DropGhost() {
  const iconId = useIconDrag((s) => s.iconId);
  const tile = useIconDrag((s) => s.tile);
  const mode = useEditor((s) => s.mode);
  const diagram = useEditor((s) => s.history.present);
  if (!iconId || !tile || mode !== "edit") return null;

  const ctx = diagramCommandCtx(diagram);
  const size = ctx.footprintOf(iconId);
  // The same refusal rule as the drop itself.
  const fits = addNode(diagram, ctx, { iconId, tile }) !== null;
  return (
    <FootprintDiamond
      footprint={{ tile, size }}
      className="footprint-diamond--ghost drop-ghost"
      testId="drop-ghost"
      ok={fits}
    />
  );
}
