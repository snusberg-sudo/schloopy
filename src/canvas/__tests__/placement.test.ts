import { describe, expect, it } from "vitest";
import { dropTile, moveDelta, spiralTiles } from "../placement";

describe("dropTile", () => {
  const size = { w: 2, h: 2 };

  it("puts the footprint's centre under the pointer", () => {
    // Tile (3,2) with a 2x2 footprint has its centre at world (4,3) = screen (64, 224).
    expect(dropTile({ panX: 0, panY: 0, zoom: 1 }, { x: 64, y: 224 }, size)).toEqual({ x: 3, y: 2 });
  });

  it("accounts for pan and zoom", () => {
    const view = { panX: 100, panY: 50, zoom: 2 };
    expect(dropTile(view, { x: 100 + 64 * 2, y: 50 + 224 * 2 }, size)).toEqual({ x: 3, y: 2 });
  });

  it("uses half of an odd footprint", () => {
    // 1x1 at tile (0,0): centre world (0.5,0.5) = screen (0, 32).
    expect(dropTile({ panX: 0, panY: 0, zoom: 1 }, { x: 0, y: 32 }, { w: 1, h: 1 })).toEqual({ x: 0, y: 0 });
  });

  it("rounds, so the footprint centre is within half a tile of the pointer", () => {
    const view = { panX: 0, panY: 0, zoom: 1 };
    // Viewport px of a world point at zoom 1, no pan.
    const at = (wx: number, wy: number) => ({ x: (wx - wy) * 64, y: (wx + wy) * 32 });
    // World (4.4, 3.4): the footprint origin is (3.4, 2.4), which rounds to (3, 2); its centre (4, 3) is 0.4 away.
    expect(dropTile(view, at(4.4, 3.4), size)).toEqual({ x: 3, y: 2 });
    // World (4.6, 3.6): origin (3.6, 2.6) rounds up to (4, 3); floor left it 0.6 away.
    expect(dropTile(view, at(4.6, 3.6), size)).toEqual({ x: 4, y: 3 });
    // World (4.4, 3.6): x rounds down, y rounds up.
    expect(dropTile(view, at(4.4, 3.6), size)).toEqual({ x: 3, y: 3 });
  });

  it("gives 0, never -0", () => {
    // World (1.2, 1.2) minus 1 is 0.2, which rounds to 0; (0.9, 0.9) minus 1 is -0.1, which rounds to -0.
    const t = dropTile({ panX: 0, panY: 0, zoom: 1 }, { x: 0, y: 0.9 * 64 }, size);
    expect(Object.is(t.x, 0) && Object.is(t.y, 0)).toBe(true);
  });
});

describe("moveDelta", () => {
  const view = { panX: 100, panY: 50, zoom: 2 };
  const from = { x: 300, y: 250 };
  // Client px of a world-tile offset: screen = (dx - dy) * 64, (dx + dy) * 32, times the zoom of 2.
  const by = (dx: number, dy: number) => ({ x: from.x + (dx - dy) * 128, y: from.y + (dx + dy) * 64 });
  it("is zero below half a tile", () => {
    expect(moveDelta(view, from, by(0.4, 0))).toEqual({ x: 0, y: 0 });
  });
  it("rounds the pointer's travel to whole tiles", () => {
    expect(moveDelta(view, from, by(3, 3))).toEqual({ x: 3, y: 3 });
    expect(moveDelta(view, from, by(0.6, 0.4))).toEqual({ x: 1, y: 0 });
  });
  it("goes negative, and gives 0 rather than -0", () => {
    expect(moveDelta(view, from, by(-2, 2))).toEqual({ x: -2, y: 2 });
    const d = moveDelta(view, from, by(-0.3, 0));
    expect(Object.is(d.x, 0)).toBe(true);
  });
});

describe("spiralTiles", () => {
  it("starts at the origin, then walks rings nearest-first", () => {
    const tiles = [...spiralTiles({ x: 5, y: 5 }, 2)];
    expect(tiles[0]).toEqual({ x: 5, y: 5 });
    // Ring 1: four edge neighbours before the four corners.
    const ring1 = tiles.slice(1, 9);
    expect(ring1.slice(0, 4).every((t) => Math.abs(t.x - 5) + Math.abs(t.y - 5) === 1)).toBe(true);
    expect(ring1.slice(4).every((t) => Math.abs(t.x - 5) === 1 && Math.abs(t.y - 5) === 1)).toBe(true);
    expect(tiles).toHaveLength(25);
    expect(new Set(tiles.map((t) => `${t.x},${t.y}`)).size).toBe(25);
  });

  it("stops at the radius cap", () => {
    expect([...spiralTiles({ x: 0, y: 0 }, 50)]).toHaveLength(101 * 101);
  });
});
