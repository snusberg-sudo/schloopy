import { describe, expect, it } from "vitest";
import { MAX_ZOOM, MIN_ZOOM, clientToScreen, zoomAt, type View } from "../viewMath";

const worldPointUnder = (v: View, c: { x: number; y: number }) => ({
  x: (c.x - v.panX) / v.zoom,
  y: (c.y - v.panY) / v.zoom,
});

describe("zoomAt", () => {
  const view: View = { panX: 40, panY: -25, zoom: 1.3 };
  const cursor = { x: 310, y: 190 };

  it("keeps the world point under the cursor fixed", () => {
    const before = worldPointUnder(view, cursor);
    const after = worldPointUnder(zoomAt(view, cursor, 1.1), cursor);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it("scales the zoom by the factor", () => {
    expect(zoomAt(view, cursor, 1.1).zoom).toBeCloseTo(1.43, 6);
  });

  it("clamps at the minimum zoom and keeps the cursor fixed", () => {
    const out = zoomAt(view, cursor, 0.001);
    expect(out.zoom).toBe(MIN_ZOOM);
    const before = worldPointUnder(view, cursor);
    const after = worldPointUnder(out, cursor);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it("clamps at the maximum zoom", () => {
    expect(zoomAt(view, cursor, 1000).zoom).toBe(MAX_ZOOM);
  });

  it("returns an equal view when already at the limit", () => {
    const atMax: View = { panX: 5, panY: 6, zoom: MAX_ZOOM };
    expect(zoomAt(atMax, cursor, 1.1)).toEqual(atMax);
  });
});

describe("clientToScreen", () => {
  it("is the identity at the default view", () => {
    expect(clientToScreen({ panX: 0, panY: 0, zoom: 1 }, { x: 12, y: 34 })).toEqual({ sx: 12, sy: 34 });
  });

  it("undoes pan and zoom", () => {
    expect(clientToScreen({ panX: 100, panY: 50, zoom: 2 }, { x: 300, y: 250 })).toEqual({
      sx: 100,
      sy: 100,
    });
  });
});
