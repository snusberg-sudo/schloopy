import { describe, expect, it } from "vitest";
import { dropTile, spiralTiles } from "../placement";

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
