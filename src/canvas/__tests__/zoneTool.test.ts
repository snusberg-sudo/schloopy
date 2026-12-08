import { describe, expect, it } from "vitest";
import {
  normalizeZoneBounds,
  resizeZoneBounds,
  sameZoneBounds,
  snapVertex,
  zoneCornerTile,
  type ZoneBounds,
} from "../zoneTool";

describe("snapVertex", () => {
  it("rounds fractional world coordinates to nearest grid vertex without -0", () => {
    expect(snapVertex({ x: 1.4, y: 2.6 })).toEqual({ x: 1, y: 3 });
    expect(snapVertex({ x: -0.2, y: -0.1 })).toEqual({ x: 0, y: 0 });
    expect(Object.is(snapVertex({ x: -0.2, y: 0 }).x, -0)).toBe(false);
  });
});

describe("normalizeZoneBounds", () => {
  it("orders corners so from < to on both axes", () => {
    expect(normalizeZoneBounds({ x: 0, y: 0 }, { x: 4, y: 3 })).toEqual({
      from: { x: 0, y: 0 },
      to: { x: 4, y: 3 },
    });
    expect(normalizeZoneBounds({ x: 4, y: 3 }, { x: 0, y: 0 })).toEqual({
      from: { x: 0, y: 0 },
      to: { x: 4, y: 3 },
    });
    expect(normalizeZoneBounds({ x: 4, y: 0 }, { x: 0, y: 3 })).toEqual({
      from: { x: 0, y: 0 },
      to: { x: 4, y: 3 },
    });
  });

  it("enforces a minimum 1x1 footprint when collapsed on one or both axes", () => {
    expect(normalizeZoneBounds({ x: 2, y: 3 }, { x: 2, y: 3 })).toEqual({
      from: { x: 2, y: 3 },
      to: { x: 3, y: 4 },
    });
    expect(normalizeZoneBounds({ x: 1, y: 2 }, { x: 5, y: 2 })).toEqual({
      from: { x: 1, y: 2 },
      to: { x: 5, y: 3 },
    });
    expect(normalizeZoneBounds({ x: 1, y: 5 }, { x: 1, y: 2 })).toEqual({
      from: { x: 1, y: 2 },
      to: { x: 2, y: 5 },
    });
  });
});

describe("zoneCornerTile", () => {
  const b: ZoneBounds = { from: { x: 1, y: 2 }, to: { x: 5, y: 4 } };

  it("returns the four isometric corners in top, right, bottom, left order", () => {
    expect(zoneCornerTile(b, "top")).toEqual({ x: 1, y: 2 });
    expect(zoneCornerTile(b, "right")).toEqual({ x: 5, y: 2 });
    expect(zoneCornerTile(b, "bottom")).toEqual({ x: 5, y: 4 });
    expect(zoneCornerTile(b, "left")).toEqual({ x: 1, y: 4 });
  });
});

describe("resizeZoneBounds", () => {
  const b: ZoneBounds = { from: { x: 0, y: 0 }, to: { x: 4, y: 3 } };

  it("moves each corner while keeping the opposite anchor fixed", () => {
    expect(resizeZoneBounds(b, "bottom", { x: 6, y: 5 })).toEqual({ from: { x: 0, y: 0 }, to: { x: 6, y: 5 } });
    expect(resizeZoneBounds(b, "top", { x: -1, y: 1 })).toEqual({ from: { x: -1, y: 1 }, to: { x: 4, y: 3 } });
    expect(resizeZoneBounds(b, "right", { x: 7, y: -2 })).toEqual({ from: { x: 0, y: -2 }, to: { x: 7, y: 3 } });
    expect(resizeZoneBounds(b, "left", { x: -2, y: 5 })).toEqual({ from: { x: -2, y: 0 }, to: { x: 4, y: 5 } });
  });

  it("clamps dragged corners to stay at least 1 tile from the opposite anchor", () => {
    expect(resizeZoneBounds(b, "bottom", { x: -3, y: -2 })).toEqual({ from: { x: 0, y: 0 }, to: { x: 1, y: 1 } });
    expect(resizeZoneBounds(b, "top", { x: 10, y: 10 })).toEqual({ from: { x: 3, y: 2 }, to: { x: 4, y: 3 } });
    expect(resizeZoneBounds(b, "right", { x: -5, y: 9 })).toEqual({ from: { x: 0, y: 2 }, to: { x: 1, y: 3 } });
    expect(resizeZoneBounds(b, "left", { x: 9, y: -5 })).toEqual({ from: { x: 3, y: 0 }, to: { x: 4, y: 1 } });
  });
});

describe("sameZoneBounds", () => {
  it("compares zone bounds by coordinate value", () => {
    expect(sameZoneBounds({ from: { x: 0, y: 0 }, to: { x: 4, y: 3 } }, { from: { x: 0, y: 0 }, to: { x: 4, y: 3 } })).toBe(true);
    expect(sameZoneBounds({ from: { x: 0, y: 0 }, to: { x: 4, y: 3 } }, { from: { x: 0, y: 0 }, to: { x: 4, y: 4 } })).toBe(false);
  });
});
