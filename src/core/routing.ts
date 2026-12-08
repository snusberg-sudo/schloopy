import { worldToScreen } from "./geometry";
import type { Footprint, ScreenPoint, Tile } from "./geometry";

const centreOf = (f: Footprint): Tile => ({
  x: f.tile.x + f.size.w / 2,
  y: f.tile.y + f.size.h / 2,
});

const samePoint = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

/** Drop repeated points and points in the middle of a straight run. A point where the route
 * reverses on itself is a real bend and stays. */
function simplify(points: Tile[]): Tile[] {
  const out: Tile[] = [];
  for (const p of points) {
    if (out.length > 0 && samePoint(out[out.length - 1], p)) continue;
    while (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const straightOn =
        (a.x === b.x && b.x === p.x && (b.y - a.y) * (p.y - b.y) > 0) ||
        (a.y === b.y && b.y === p.y && (b.x - a.x) * (p.x - b.x) > 0);
      if (!straightOn) break;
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

const legStops = (stops: Tile[], j: number): [Tile, Tile, Tile] => [
  stops[j],
  { x: stops[j + 1].x, y: stops[j].y },
  stops[j + 1],
];

/** Distance from `p` to the axis-aligned segment `a`-`b`. */
function distanceToSegment(p: Tile, a: Tile, b: Tile): number {
  const dx = Math.min(Math.max(p.x, Math.min(a.x, b.x)), Math.max(a.x, b.x)) - p.x;
  const dy = Math.min(Math.max(p.y, Math.min(a.y, b.y)), Math.max(a.y, b.y)) - p.y;
  return Math.hypot(dx, dy);
}

/**
 * Where in `waypoints` a new waypoint belongs, so the route still visits them in order:
 * the index of the leg (source to first waypoint, waypoint to waypoint, ..., last waypoint
 * to target) whose L-shaped run passes nearest `point` (world tiles). A tie goes to the earlier leg.
 */
export function waypointInsertIndex(from: Footprint, to: Footprint, waypoints: Tile[], point: Tile): number {
  const stops = [centreOf(from), ...waypoints.map((w) => ({ x: w.x + 0.5, y: w.y + 0.5 })), centreOf(to)];
  let best = 0;
  let bestDistance = Infinity;
  for (let j = 0; j + 1 < stops.length; j++) {
    const [a, corner, b] = legStops(stops, j);
    const dist = Math.min(distanceToSegment(point, a, corner), distanceToSegment(point, corner, b));
    if (dist < bestDistance) {
      best = j;
      bestDistance = dist;
    }
  }
  return best;
}

/** The point halfway along an axis-aligned route by length (the origin for an empty route). */
export function routeMidpoint(points: Tile[]): Tile {
  if (points.length === 0) return { x: 0, y: 0 };
  const lengths = points.slice(1).map((p, i) => Math.abs(p.x - points[i].x) + Math.abs(p.y - points[i].y));
  let remaining = lengths.reduce((sum, l) => sum + l, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i]) {
      const t = lengths[i] === 0 ? 0 : remaining / lengths[i];
      const a = points[i];
      const b = points[i + 1];
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= lengths[i];
  }
  return points[points.length - 1];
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
