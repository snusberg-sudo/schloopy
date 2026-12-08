import { nodeFootprint, type CommandCtx } from "../core/commands";
import { worldToScreen, type Footprint, type ScreenPoint } from "../core/geometry";
import type { Diagram } from "../core/model";
import { footprintOf } from "../icons/registry";

export type ItemKind = "node" | "connector" | "zone" | "text";

/** Something with a footprint that can be selected, marquee-selected and moved: its id, kind and footprint (tiles). */
export type CanvasItem = { id: string; kind: ItemKind; footprint: Footprint };

/** A screen-aligned rectangle in canvas px (the space of worldToScreen). */
export type ScreenRect = { left: number; top: number; right: number; bottom: number };

type ItemSource = {
  kind: ItemKind;
  /** Matches the DOM element that carries the item's id; its hit target sits inside it. */
  selector: string;
  idAttr: string;
  /** The items that have a footprint (selection overlay, marquee). Connectors have none, so they are only clicked. */
  list?(d: Diagram): CanvasItem[];
};

const ctx: CommandCtx = { footprintOf };

/** One source per kind of selectable item. Zones and text labels register here when they are drawn. */
const SOURCES: ItemSource[] = [
  {
    kind: "node",
    selector: "[data-node-id]",
    idAttr: "data-node-id",
    list: (d) => d.nodes.map((n) => ({ id: n.id, kind: "node", footprint: nodeFootprint(n, ctx) })),
  },
  // A connector's wide invisible hit path; the visible path carries data-connector-id.
  { kind: "connector", selector: "[data-connector-hit]", idAttr: "data-connector-hit" },
];

/** The selectable item a pointer target belongs to, if any. */
export function itemAtTarget(target: EventTarget | null): { id: string; kind: ItemKind } | null {
  if (!(target instanceof Element)) return null;
  for (const source of SOURCES) {
    const id = target.closest(source.selector)?.getAttribute(source.idAttr);
    if (id) return { id, kind: source.kind };
  }
  return null;
}

/** Every item that has a footprint. */
export const canvasItems = (d: Diagram): CanvasItem[] => SOURCES.flatMap((s) => s.list?.(d) ?? []);

/** The ids of the items whose footprint centre lies inside `rect`. */
export function itemsInRect(d: Diagram, rect: ScreenRect): string[] {
  return canvasItems(d)
    .filter(({ footprint: f }) => {
      const c: ScreenPoint = worldToScreen({ x: f.tile.x + f.size.w / 2, y: f.tile.y + f.size.h / 2 });
      return c.sx >= rect.left && c.sx <= rect.right && c.sy >= rect.top && c.sy <= rect.bottom;
    })
    .map((i) => i.id);
}
