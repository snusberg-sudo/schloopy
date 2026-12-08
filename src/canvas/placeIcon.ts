import { addNode } from "../core/commands";
import type { Tile } from "../core/geometry";
import { footprintOf } from "../icons/registry";
import { useEditor } from "../store/editorStore";
import { dropTile, spiralTiles } from "./placement";

/** Add `iconId` at the first tile `candidates` offers that is free, and select it. False if none is. */
function place(iconId: string, candidates: Iterable<Tile>): boolean {
  const { mode, dispatch, select } = useEditor.getState();
  if (mode === "view") return false;
  let placed: string | undefined;
  const ok = dispatch((d, ctx) => {
    for (const tile of candidates) {
      const added = addNode(d, ctx, { iconId, tile });
      if (added) {
        placed = added.id;
        return added.diagram;
      }
    }
    return null;
  });
  if (ok && placed !== undefined) select([placed]);
  return ok;
}

/** Drop: the one tile under the footprint's centre; refused (false, nothing changes) if it overlaps. */
export function placeIconAt(iconId: string, tile: Tile): boolean {
  return place(iconId, [tile]);
}

/** Double-click or Enter: the free tile nearest the viewport centre (the canvas is full-bleed). */
export function placeIconNearCentre(iconId: string): boolean {
  const centre = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const origin = dropTile(useEditor.getState().view, centre, footprintOf(iconId));
  return place(iconId, spiralTiles(origin));
}
