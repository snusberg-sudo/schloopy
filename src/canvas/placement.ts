import { screenToWorld, snapToTile, type Size, type Tile } from "../core/geometry";
import { clientToScreen, type View } from "./viewMath";

/** The farthest ring (in tiles) searched for a free tile around the viewport centre. */
export const MAX_FREE_TILE_RADIUS = 50;

/**
 * The tile a footprint of `size` lands on when its centre is at `local`
 * (viewport-relative client px): the world point minus half the footprint, snapped.
 * The drop ghost and the drop itself share this rule.
 */
export function dropTile(view: View, local: { x: number; y: number }, size: Size): Tile {
  const world = screenToWorld(clientToScreen(view, local));
  return snapToTile({ x: world.x - size.w / 2, y: world.y - size.h / 2 });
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
