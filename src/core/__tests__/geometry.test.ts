import { describe, expect, it } from "vitest";
import {
  compareDepth,
  footprintCorners,
  footprintsOverlap,
  screenToWorld,
  snapToTile,
  worldToScreen,
} from "../geometry";

describe("projection", () => {
  it("projects tile axes to the isometric screen axes", () => {
    expect(worldToScreen({ x: 1, y: 0 })).toEqual({ sx: 64, sy: 32 });
    expect(worldToScreen({ x: 0, y: 1 })).toEqual({ sx: -64, sy: 32 });
  });

  it("round-trips 20 random points", () => {
    for (let i = 0; i < 20; i++) {
      const p = { x: (Math.random() - 0.5) * 200, y: (Math.random() - 0.5) * 200 };
      const back = screenToWorld(worldToScreen(p));
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it("snaps to the tile by flooring", () => {
    expect(snapToTile({ x: 2.7, y: -0.2 })).toEqual({ x: 2, y: -1 });
  });
});

describe("footprints", () => {
  const f = (x: number, y: number, w = 2, h = 2) => ({ tile: { x, y }, size: { w, h } });

  it("returns corners as top, right, bottom, left", () => {
    expect(footprintCorners(f(0, 0, 2, 1))).toEqual([
      { sx: 0, sy: 0 },
      { sx: 128, sy: 64 },
      { sx: 64, sy: 96 },
      { sx: -64, sy: 32 },
    ]);
  });

  it("detects overlap", () => {
    expect(footprintsOverlap(f(0, 0), f(1, 1))).toBe(true);
    expect(footprintsOverlap(f(0, 0), f(2, 0))).toBe(false);
    expect(footprintsOverlap(f(0, 0), f(0, 2))).toBe(false);
  });

  it("orders by depth with x tie-break", () => {
    expect(compareDepth(f(0, 0), f(1, 1))).toBeLessThan(0);
    expect(compareDepth(f(1, 1), f(0, 0))).toBeGreaterThan(0);
    expect(compareDepth(f(0, 2), f(2, 0))).toBeLessThan(0);
    expect(compareDepth(f(2, 0), f(0, 2))).toBeGreaterThan(0);
    expect(compareDepth(f(1, 1), f(1, 1))).toBe(0);
  });

  it("uses the near corner, so footprint size matters", () => {
    // 3x3 at (1,1) has near-corner sum 8; 1x1 at (2,2) has sum 6.
    expect(compareDepth(f(1, 1, 3, 3), f(2, 2, 1, 1))).toBeGreaterThan(0);
    expect(compareDepth(f(2, 2, 1, 1), f(1, 1, 3, 3))).toBeLessThan(0);
    // Equal near-corner sums (6) tie-break on smaller tile.x.
    expect(compareDepth(f(0, 0, 3, 3), f(2, 2, 1, 1))).toBeLessThan(0);
  });
});
