import { describe, expect, it } from "vitest";
import type { Footprint, Tile } from "../geometry";
import { routeConnector, routeMidpoint, routeToPathD, waypointInsertIndex } from "../routing";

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

describe("waypointInsertIndex", () => {
  // A at (0,0) and B at (8,0), both 2x2: the unbent route runs along y = 1 from x = 2 to x = 8.
  const a = fp(0, 0);
  const b = fp(8, 0);

  it("is 0 when there are no waypoints", () => {
    expect(waypointInsertIndex(a, b, [], { x: 5, y: 1 })).toBe(0);
  });

  it("puts a new waypoint before the first one when the click is nearest the leg from the source", () => {
    // Waypoint centre (5.5, 6.5): leg 0 runs (1,1) -> (5.5,1) -> (5.5,6.5); leg 1 runs on to (9,6.5) -> (9,1).
    const wps = [{ x: 5, y: 6 }];
    expect(waypointInsertIndex(a, b, wps, { x: 3, y: 1 })).toBe(0);
  });

  it("puts a new waypoint after the last one when the click is nearest the leg to the target", () => {
    const wps = [{ x: 5, y: 6 }];
    expect(waypointInsertIndex(a, b, wps, { x: 8, y: 3 })).toBe(1);
  });

  it("picks the middle leg between two waypoints", () => {
    const wps = [
      { x: 2, y: 5 },
      { x: 9, y: 5 },
    ];
    expect(waypointInsertIndex(a, b, wps, { x: 5, y: 5 })).toBe(1);
  });

  it("still finds the leg when a waypoint sits on the route's straight line", () => {
    // Waypoint centre (4.5, 1.5) is off the y = 1 line; the click on the second leg lands after it.
    const wps = [{ x: 4, y: 1 }];
    expect(waypointInsertIndex(a, b, wps, { x: 7, y: 1 })).toBe(1);
  });
});

describe("routeMidpoint", () => {
  it("is the middle of a straight route", () => {
    expect(
      routeMidpoint([
        { x: 2, y: 1 },
        { x: 6, y: 1 },
      ]),
    ).toEqual({ x: 4, y: 1 });
  });

  it("is the middle by length across a corner", () => {
    expect(
      routeMidpoint([
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 2, y: 6 },
      ]),
    ).toEqual({ x: 2, y: 2 });
  });

  it("is the only point of a one-point route and the origin of an empty one", () => {
    expect(routeMidpoint([{ x: 3, y: 4 }])).toEqual({ x: 3, y: 4 });
    expect(routeMidpoint([])).toEqual({ x: 0, y: 0 });
  });
});

describe("routeConnector with a waypoint that sends the route back on itself", () => {
  it("keeps the waypoint when it lies behind the source on the same row", () => {
    // 1x1 nodes: both centres and the waypoint centre (-2.5, 0.5) share y = 0.5, so the route doubles back along x.
    const r = routeConnector(fp(0, 0, 1, 1), fp(6, 0, 1, 1), [{ x: -3, y: 0 }]);
    expect(r).toContainEqual({ x: -2.5, y: 0.5 });
    expect(axisAligned(r)).toBe(true);
  });

  it("keeps a waypoint on the row of both nodes that lies past the target", () => {
    // A waypoint tile (10, 1) centre (10.5, 1.5): out past B and back.
    const r = routeConnector(fp(0, 0), fp(6, 0), [{ x: 10, y: 1 }]);
    expect(r).toContainEqual({ x: 10.5, y: 1.5 });
  });
});
