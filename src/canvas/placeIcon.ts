import { addNode, embedUserIcon, type CommandCtx } from "../core/commands";
import type { Size, Tile } from "../core/geometry";
import { newId } from "../core/model";
import { parseUserIconId, userIconId } from "../icons/myIcons";
import { footprintOf } from "../icons/registry";
import { usePersistence } from "../persistence/persistenceStore";
import { useEditor } from "../store/editorStore";
import { canvasCentre } from "./canvasHost";
import { dropTile, spiralTiles } from "./placement";

/** Footprint of an icon being dragged or placed from the library (ignores conflicting diagram embeds). */
export function libraryFootprintOf(iconId: string): Size {
  const rawUserId = parseUserIconId(iconId);
  if (rawUserId !== null) {
    const myIcon = usePersistence.getState().myIcons.find((u) => u.id === rawUserId);
    if (myIcon) return myIcon.footprint;
  }
  return footprintOf(iconId);
}

/** Add `iconId` at the first tile `candidates` offers that is free, and select it. False if none is. */
function place(iconId: string, candidates: Iterable<Tile>): boolean {
  const { mode, dispatch, select } = useEditor.getState();
  if (mode === "view") return false;
  const rawUserId = parseUserIconId(iconId);
  const myIcons = usePersistence.getState().myIcons;
  const myIcon = rawUserId !== null ? myIcons.find((u) => u.id === rawUserId) : undefined;
  let placed: string | undefined;
  const ok = dispatch((d, ctx) => {
    let targetIconId = iconId;
    let iconToEmbed = myIcon;
    let effectiveCtx: CommandCtx = ctx;

    if (myIcon) {
      const embedded = d.userIcons.find((u) => u.id === myIcon.id);
      if (embedded && embedded.svgDataUrl !== myIcon.svgDataUrl) {
        const usedIds = new Set<string>([
          ...d.userIcons.map((u) => u.id),
          ...myIcons.map((u) => u.id),
        ]);
        let freshId = newId();
        while (usedIds.has(freshId)) {
          freshId = newId();
        }
        targetIconId = userIconId(freshId);
        iconToEmbed = {
          ...myIcon,
          id: freshId,
          footprint: { ...myIcon.footprint },
          calibration: { ...myIcon.calibration },
        };
        effectiveCtx = {
          footprintOf: (id) => (id === targetIconId ? myIcon.footprint : ctx.footprintOf(id)),
        };
      } else if (!embedded) {
        effectiveCtx = {
          footprintOf: (id) => (id === targetIconId ? myIcon.footprint : ctx.footprintOf(id)),
        };
      }
    }

    for (const tile of candidates) {
      const added = addNode(d, effectiveCtx, { iconId: targetIconId, tile });
      if (added) {
        placed = added.id;
        return iconToEmbed ? embedUserIcon(added.diagram, iconToEmbed) : added.diagram;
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

/** Double-click or Enter: the free tile nearest the centre of the canvas element. */
export function placeIconNearCentre(iconId: string): boolean {
  const { view } = useEditor.getState();
  const origin = dropTile(view, canvasCentre(), libraryFootprintOf(iconId));
  return place(iconId, spiralTiles(origin));
}
