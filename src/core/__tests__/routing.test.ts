import { describe, expect, it } from "vitest";
import type { Footprint, Tile } from "../geometry";
import { routeConnector, routeToPathD } from "../routing";

const fp = (x: number, y: number, w = 2, h = 2): Footprint => ({
  tile: { x, y },
  size: { w, h },
});

const axisAligned = (pts: Tile[]) =>
  pts.slice(1).every((p, i) => p.x === pts[i].x || p.y === pts[i].y);

describe("routeConnector", () => {
  it("routes two nodes on the same row as a straight line between facing side midpoints", () => {
    expect(routeConnector(fp(0, 0), fp(6, 0), [])).toEqual([
      { x: 2, y: 1 },
      { x: 6, y: 1 },
    ]);
  });

  it("routes diagonal nodes with one x-then-y corner, all segments axis-aligned", () => {
    const r = routeConnector(fp(0, 0), fp(6, 6), []);
    expect(r).toEqual([
      { x: 2, y: 1 },
      { x: 7, y: 1 },
      { x: 7, y: 6 },
    ]);
    expect(axisAligned(r)).toBe(true);
  });

  it("passes through the tile centre of a waypoint", () => {
    const r = routeConnector(fp(0, 0), fp(6, 0), [{ x: 3, y: 8 }]);
    expect(r).toContainEqual({ x: 3.5, y: 8.5 });
    expect(axisAligned(r)).toBe(true);
  });

  it("uses the footprint centre for non-square and 1x1 footprints", () => {
    const r = routeConnector(fp(0, 0, 1, 1), fp(4, 0, 1, 1), []);
    expect(r).toEqual([
      { x: 1, y: 0.5 },
      { x: 4, y: 0.5 },
    ]);
  });

  it("leaves a source going up the y axis through its side midpoint", () => {
    const r = routeConnector(fp(0, 0), fp(0, 6), []);
    expect(r).toEqual([
      { x: 1, y: 2 },
      { x: 1, y: 6 },
    ]);
  });
});

describe("routeToPathD", () => {
  it("draws a straight route with one M and one L and no curves", () => {
    const d = routeToPathD(routeConnector(fp(0, 0), fp(6, 0), []));
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d.match(/L/g)).toHaveLength(1);
    expect(d).not.toContain("Q");
  });

  it("rounds a corner with a quadratic curve", () => {
    const d = routeToPathD(routeConnector(fp(0, 0), fp(6, 6), []));
    expect(d).toContain("Q");
  });

  it("clamps the corner radius to half the shorter adjacent segment", () => {
    const d = routeToPathD(
      [
        { x: 0, y: 0 },
        { x: 0.1, y: 0 },
        { x: 0.1, y: 5 },
      ],
      100,
    );
    // first segment spans (0,0)->(6.4,3.2) on screen; radius clamps to half its length
    const m = d.match(/L ([-\d.]+) ([-\d.]+) Q/);
    expect(m).not.toBeNull();
    const len = Math.hypot(6.4 - Number(m![1]), 3.2 - Number(m![2]));
    expect(len).toBeCloseTo(Math.hypot(6.4, 3.2) / 2, 1);
  });
});
