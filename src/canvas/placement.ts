import { screenToWorld, type Size, type Tile } from "../core/geometry";
import { clientToScreen, type View } from "./viewMath";

/** The farthest ring (in tiles) searched for a free tile around the viewport centre. */
export const MAX_FREE_TILE_RADIUS = 50;

/** Nearest whole tile per axis (`|| 0` keeps -0 out of tile coordinates). */
const roundToTile = (p: Tile): Tile => ({ x: Math.round(p.x) || 0, y: Math.round(p.y) || 0 });

/**
 * The tile a footprint of `size` lands on when its centre is at `local`
 * (viewport-relative client px): the world point minus half the footprint, rounded
 * so the footprint centre ends up within half a tile of the pointer.
 * The drop ghost and the drop itself share this rule.
 */
export function dropTile(view: View, local: { x: number; y: number }, size: Size): Tile {
  const world = screenToWorld(clientToScreen(view, local));
  return roundToTile({ x: world.x - size.w / 2, y: world.y - size.h / 2 });
}

/** Whole tiles the pointer has travelled from `from` to `to` (viewport-relative client px), rounded. */
export function moveDelta(view: View, from: { x: number; y: number }, to: { x: number; y: number }): Tile {
  const a = screenToWorld(clientToScreen(view, from));
  const b = screenToWorld(clientToScreen(view, to));
  return roundToTile({ x: b.x - a.x, y: b.y - a.y });
}

/**
 * `origin` first, then the surrounding Chebyshev rings out to `maxRadius`,
 * each ring nearest-first (straight-line distance from the origin).
 */
export function* spiralTiles(origin: Tile, maxRadius = MAX_FREE_TILE_RADIUS): Generator<Tile> {
  yield origin;
  for (let r = 1; r <= maxRadius; r++) {
    const ring: Tile[] = [];
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push({ x: origin.x + dx, y: origin.y + dy });
      }
    }
    const dist = (t: Tile) => (t.x - origin.x) ** 2 + (t.y - origin.y) ** 2;
    ring.sort((a, b) => dist(a) - dist(b) || a.y - b.y || a.x - b.x);
    yield* ring;
  }
}

/** One tile per arrow key, along the tile axes (+x runs down-right, +y down-left). */
export const ARROW_DELTAS: Record<string, Tile> = {
  ArrowRight: { x: 1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowDown: { x: 0, y: 1 },
  ArrowUp: { x: 0, y: -1 },
};
