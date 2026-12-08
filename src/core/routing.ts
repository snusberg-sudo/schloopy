import { worldToScreen } from "./geometry";
import type { Footprint, ScreenPoint, Tile } from "./geometry";

const centreOf = (f: Footprint): Tile => ({
  x: f.tile.x + f.size.w / 2,
  y: f.tile.y + f.size.h / 2,
});

const samePoint = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

/** Drop repeated points and points in the middle of a straight run. */
function simplify(points: Tile[]): Tile[] {
  const out: Tile[] = [];
  for (const p of points) {
    if (out.length > 0 && samePoint(out[out.length - 1], p)) continue;
    while (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const collinear = (a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y);
      if (!collinear) break;
      out.pop();
    }
    out.push(p);
  }
  return out;
}

const strictlyInside = (p: Tile, f: Footprint) =>
  p.x > f.tile.x &&
  p.x < f.tile.x + f.size.w &&
  p.y > f.tile.y &&
  p.y < f.tile.y + f.size.h;

/**
 * Replaces the start of an axis-aligned polyline with the point where it first
 * leaves `f`, dropping the points that lie inside. The polyline must start
 * inside `f`; if it never leaves, it is returned unchanged.
 */
function clipStart(points: Tile[], f: Footprint): Tile[] {
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i];
    const q = points[i + 1];
    if (strictlyInside(q, f)) continue;
    const { x, y } = f.tile;
    const { w, h } = f.size;
    const exit: Tile =
      p.y === q.y
        ? { x: q.x > p.x ? x + w : x, y: p.y }
        : { x: p.x, y: q.y > p.y ? y + h : y };
    return simplify([exit, ...points.slice(i + 1)]);
  }
  return points;
}

/**
 * Orthogonal world-space route from `from` to `to` through each waypoint tile.
 * Every leg goes x first, then y; the ends are clipped to the footprint
 * boundaries where the route leaves the source and enters the target.
 */
export function routeConnector(from: Footprint, to: Footprint, waypoints: Tile[]): Tile[] {
  const stops = [
    centreOf(from),
    ...waypoints.map((w) => ({ x: w.x + 0.5, y: w.y + 0.5 })),
    centreOf(to),
  ];
  const path: Tile[] = [stops[0]];
  for (const stop of stops.slice(1)) {
    const last = path[path.length - 1];
    path.push({ x: stop.x, y: last.y }, stop);
  }
  const clippedStart = clipStart(simplify(path), from);
  return clipStart(clippedStart.slice().reverse(), to).reverse();
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (p: ScreenPoint) => `${round2(p.sx)} ${round2(p.sy)}`;

/**
 * SVG path (screen space) through world `points`, with corners rounded by
 * quadratic curves. The radius is clamped to half the shorter adjacent segment.
 */
export function routeToPathD(points: Tile[], cornerRadius = 6): string {
  if (points.length === 0) return "";
  const s = points.map(worldToScreen);
  let d = `M ${fmt(s[0])}`;
  for (let i = 1; i < s.length; i++) {
    const cur = s[i];
    const next = s[i + 1];
    if (!next) {
      d += ` L ${fmt(cur)}`;
      break;
    }
    const prev = s[i - 1];
    const lenIn = Math.hypot(cur.sx - prev.sx, cur.sy - prev.sy);
    const lenOut = Math.hypot(next.sx - cur.sx, next.sy - cur.sy);
    const cross =
      (cur.sx - prev.sx) * (next.sy - cur.sy) - (cur.sy - prev.sy) * (next.sx - cur.sx);
    const r = Math.min(cornerRadius, lenIn / 2, lenOut / 2);
    if (r <= 0 || Math.abs(cross) < 1e-9) {
      d += ` L ${fmt(cur)}`;
      continue;
    }
    const before = {
      sx: cur.sx + ((prev.sx - cur.sx) / lenIn) * r,
      sy: cur.sy + ((prev.sy - cur.sy) / lenIn) * r,
    };
    const after = {
      sx: cur.sx + ((next.sx - cur.sx) / lenOut) * r,
      sy: cur.sy + ((next.sy - cur.sy) / lenOut) * r,
    };
    d += ` L ${fmt(before)} Q ${fmt(cur)} ${fmt(after)}`;
  }
  return d;
}
