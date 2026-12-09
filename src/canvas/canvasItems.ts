import { nodeFootprint } from "../core/commands";
import { worldToScreen, type Footprint, type ScreenPoint } from "../core/geometry";
import type { Diagram, TextLabel, Zone } from "../core/model";
import { diagramCommandCtx } from "../icons/myIcons";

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
  /** Items with a footprint (selection overlay, marquee). When `ids` is passed, computes footprints only for matching ids. */
  list?(d: Diagram, ids?: ReadonlySet<string>): CanvasItem[];
};

export function zoneFootprint(z: Pick<Zone, "from" | "to">): Footprint {
  return {
    tile: z.from,
    size: { w: Math.max(1, z.to.x - z.from.x), h: Math.max(1, z.to.y - z.from.y) },
  };
}

export function textFootprint(t: Pick<TextLabel, "tile">): Footprint {
  return { tile: t.tile, size: { w: 1, h: 1 } };
}

/** One source per kind of selectable item. */
const SOURCES: ItemSource[] = [
  {
    kind: "node",
    selector: "[data-node-id]",
    idAttr: "data-node-id",
    list: (d, ids) => {
      const ctx = diagramCommandCtx(d);
      return (ids ? d.nodes.filter((n) => ids.has(n.id)) : d.nodes).map((n) => ({
        id: n.id,
        kind: "node",
        footprint: nodeFootprint(n, ctx),
      }));
    },
  },
  // A connector's wide invisible hit path; the visible path carries data-connector-id.
  { kind: "connector", selector: "[data-connector-hit]", idAttr: "data-connector-hit" },
  {
    kind: "zone",
    selector: "[data-zone-id]",
    idAttr: "data-zone-id",
    list: (d, ids) =>
      (ids ? d.zones.filter((z) => ids.has(z.id)) : d.zones).map((z) => ({
        id: z.id,
        kind: "zone",
        footprint: zoneFootprint(z),
      })),
  },
  {
    kind: "text",
    selector: "[data-text-id]",
    idAttr: "data-text-id",
    list: (d, ids) =>
      (ids ? d.texts.filter((t) => ids.has(t.id)) : d.texts).map((t) => ({
        id: t.id,
        kind: "text",
        footprint: textFootprint(t),
      })),
  },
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

/** Footprints only for the items whose ids are in `ids`. */
export function canvasItemsForIds(d: Diagram, ids: ReadonlySet<string>): CanvasItem[] {
  if (ids.size === 0) return [];
  return SOURCES.flatMap((s) => s.list?.(d, ids) ?? []);
}

/** The ids of the items whose footprint centre lies inside `rect`. */
export function itemsInRect(d: Diagram, rect: ScreenRect): string[] {
  return canvasItems(d)
    .filter(({ footprint: f }) => {
      const c: ScreenPoint = worldToScreen({ x: f.tile.x + f.size.w / 2, y: f.tile.y + f.size.h / 2 });
      return c.sx >= rect.left && c.sx <= rect.right && c.sy >= rect.top && c.sy <= rect.bottom;
    })
    .map((i) => i.id);
}
