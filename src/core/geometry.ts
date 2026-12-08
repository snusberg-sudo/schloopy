export const TILE_W = 128;
export const TILE_H = 64;

/** A position in world units (integers when it names a whole tile). */
export type Tile = { x: number; y: number };
export type ScreenPoint = { sx: number; sy: number };
export type Size = { w: number; h: number };
export type Footprint = { tile: Tile; size: Size };

export function worldToScreen(w: Tile): ScreenPoint {
  return { sx: ((w.x - w.y) * TILE_W) / 2, sy: ((w.x + w.y) * TILE_H) / 2 };
}

/** Inverse of worldToScreen; the result is fractional. */
export function screenToWorld(p: ScreenPoint): Tile {
  const a = (2 * p.sx) / TILE_W; // x - y
  const b = (2 * p.sy) / TILE_H; // x + y
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export function snapToTile(w: Tile): Tile {
  return { x: Math.floor(w.x), y: Math.floor(w.y) };
}

/** Diamond corners on screen: top, right, bottom, left. */
export function footprintCorners(
  f: Footprint,
): [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint] {
  const { x, y } = f.tile;
  const { w, h } = f.size;
  return [
    worldToScreen({ x, y }),
    worldToScreen({ x: x + w, y }),
    worldToScreen({ x: x + w, y: y + h }),
    worldToScreen({ x, y: y + h }),
  ];
}

/** True when the two footprints share area; touching edges do not count. */
export function footprintsOverlap(a: Footprint, b: Footprint): boolean {
  return (
    a.tile.x < b.tile.x + b.size.w &&
    b.tile.x < a.tile.x + a.size.w &&
    a.tile.y < b.tile.y + b.size.h &&
    b.tile.y < a.tile.y + a.size.h
  );
}

/**
 * Painter's-order comparator: negative when `a` should be drawn before `b`.
 * Ascending near-corner sum (x + w) + (y + h), then smaller tile.x first.
 */
export function compareDepth(a: Footprint, b: Footprint): number {
  const near = (f: Footprint) => f.tile.x + f.size.w + f.tile.y + f.size.h;
  return near(a) - near(b) || a.tile.x - b.tile.x;
}
