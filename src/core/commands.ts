import { footprintsOverlap, type Footprint, type Size, type Tile } from "./geometry";
import { waypointInsertIndex } from "./routing";
import {
  newId,
  type Connector,
  type Diagram,
  type DiagramNode,
  type TextLabel,
  type UserIcon,
  type Zone,
} from "./model";

/** Pure editing commands. A refused command returns null; a command that
 * changes nothing returns the same diagram reference. Inputs are never mutated. */

export type CommandCtx = { footprintOf(iconId: string): Size };

const DUPLICATE_OFFSET: Tile = { x: 2, y: 2 };
const MAX_SEARCH_RADIUS = 50;

export function nodeFootprint(n: DiagramNode, ctx: CommandCtx): Footprint {
  return { tile: n.tile, size: ctx.footprintOf(n.iconId) };
}

function overlapsAny(f: Footprint, nodes: DiagramNode[], ctx: CommandCtx): boolean {
  return nodes.some((n) => footprintsOverlap(f, nodeFootprint(n, ctx)));
}

const shift = (t: Tile, delta: Tile): Tile => ({ x: t.x + delta.x, y: t.y + delta.y });

export function addNode(
  d: Diagram,
  ctx: CommandCtx,
  input: { iconId: string; tile: Tile; label?: string },
): { diagram: Diagram; id: string } | null {
  const footprint = { tile: input.tile, size: ctx.footprintOf(input.iconId) };
  if (overlapsAny(footprint, d.nodes, ctx)) return null;
  const node: DiagramNode = {
    id: newId(),
    iconId: input.iconId,
    tile: input.tile,
    intensity: 0.5,
    play: false,
    ...(input.label !== undefined ? { label: input.label } : {}),
  };
  return { diagram: { ...d, nodes: [...d.nodes, node] }, id: node.id };
}

export function moveItems(
  d: Diagram,
  ctx: CommandCtx,
  ids: string[],
  delta: Tile,
): Diagram | null {
  if (delta.x === 0 && delta.y === 0) return d;
  const moving = new Set(ids);
  const hit =
    d.nodes.some((n) => moving.has(n.id)) ||
    d.zones.some((z) => moving.has(z.id)) ||
    d.texts.some((t) => moving.has(t.id));
  if (!hit) return d;

  const nodes = d.nodes.map((n) => (moving.has(n.id) ? { ...n, tile: shift(n.tile, delta) } : n));
  const still = nodes.filter((n) => !moving.has(n.id));
  for (const n of nodes) {
    if (moving.has(n.id) && overlapsAny(nodeFootprint(n, ctx), still, ctx)) return null;
  }

  return {
    ...d,
    nodes,
    connectors: d.connectors.map((c) =>
      moving.has(c.from.nodeId) && moving.has(c.to.nodeId) && c.waypoints.length > 0
        ? { ...c, waypoints: c.waypoints.map((w) => shift(w, delta)) }
        : c,
    ),
    zones: d.zones.map((z) =>
      moving.has(z.id) ? { ...z, from: shift(z.from, delta), to: shift(z.to, delta) } : z,
    ),
    texts: d.texts.map((t) => (moving.has(t.id) ? { ...t, tile: shift(t.tile, delta) } : t)),
  };
}

/** Deletes the given items; connectors touching a deleted node go with it. */
export function deleteItems(d: Diagram, ids: string[]): Diagram {
  const gone = new Set(ids);
  const nodes = d.nodes.filter((n) => !gone.has(n.id));
  const connectors = d.connectors.filter(
    (c) => !gone.has(c.id) && !gone.has(c.from.nodeId) && !gone.has(c.to.nodeId),
  );
  const zones = d.zones.filter((z) => !gone.has(z.id));
  const texts = d.texts.filter((t) => !gone.has(t.id));
  if (
    nodes.length === d.nodes.length &&
    connectors.length === d.connectors.length &&
    zones.length === d.zones.length &&
    texts.length === d.texts.length
  ) {
    return d;
  }
  return { ...d, nodes, connectors, zones, texts };
}

/** Tiles in Chebyshev ring `r` around `c`: top row, right column, bottom row, left column. */
function* ringTiles(c: Tile, r: number): Generator<Tile> {
  if (r === 0) {
    yield c;
    return;
  }
  for (let x = c.x - r; x <= c.x + r; x++) yield { x, y: c.y - r };
  for (let y = c.y - r + 1; y <= c.y + r; y++) yield { x: c.x + r, y };
  for (let x = c.x + r - 1; x >= c.x - r; x--) yield { x, y: c.y + r };
  for (let y = c.y + r - 1; y > c.y - r; y--) yield { x: c.x - r, y };
}

function nearestFreeTile(
  intended: Tile,
  size: Size,
  occupied: DiagramNode[],
  ctx: CommandCtx,
): Tile | null {
  for (let r = 0; r <= MAX_SEARCH_RADIUS; r++) {
    for (const tile of ringTiles(intended, r)) {
      if (!overlapsAny({ tile, size }, occupied, ctx)) return tile;
    }
  }
  return null;
}

export function duplicateItems(
  d: Diagram,
  ctx: CommandCtx,
  ids: string[],
): { diagram: Diagram; ids: string[] } {
  const wanted = new Set(ids);
  const newIds: string[] = [];
  const nodes = [...d.nodes];
  const copyOf = new Map<string, string>();

  for (const n of d.nodes) {
    if (!wanted.has(n.id)) continue;
    const tile = nearestFreeTile(
      shift(n.tile, DUPLICATE_OFFSET),
      ctx.footprintOf(n.iconId),
      nodes,
      ctx,
    );
    if (!tile) continue;
    const copy = { ...n, id: newId(), tile };
    nodes.push(copy);
    copyOf.set(n.id, copy.id);
    newIds.push(copy.id);
  }

  const connectors = d.connectors.flatMap((c): Connector[] => {
    const from = copyOf.get(c.from.nodeId);
    const to = copyOf.get(c.to.nodeId);
    if (!from || !to) return [];
    const copy = {
      ...c,
      id: newId(),
      from: { nodeId: from },
      to: { nodeId: to },
      waypoints: c.waypoints.map((w) => shift(w, DUPLICATE_OFFSET)),
    };
    newIds.push(copy.id);
    return [copy];
  });

  const zones = d.zones
    .filter((z) => wanted.has(z.id))
    .map((z) => {
      const copy = {
        ...z,
        id: newId(),
        from: shift(z.from, DUPLICATE_OFFSET),
        to: shift(z.to, DUPLICATE_OFFSET),
      };
      newIds.push(copy.id);
      return copy;
    });

  const texts = d.texts
    .filter((t) => wanted.has(t.id))
    .map((t) => {
      const copy = { ...t, id: newId(), tile: shift(t.tile, DUPLICATE_OFFSET) };
      newIds.push(copy.id);
      return copy;
    });

  if (newIds.length === 0) return { diagram: d, ids: [] };
  return {
    diagram: {
      ...d,
      nodes,
      connectors: [...d.connectors, ...connectors],
      zones: [...d.zones, ...zones],
      texts: [...d.texts, ...texts],
    },
    ids: newIds,
  };
}

type ItemPatch =
  | Partial<DiagramNode>
  | Partial<Connector>
  | Partial<Zone>
  | Partial<TextLabel>;

function patchIn<T extends { id: string }>(
  items: T[],
  id: string,
  patch: Partial<T>,
): T[] | null {
  const i = items.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const current = items[i];
  const changed = (Object.keys(patch) as (keyof T)[]).some((k) => current[k] !== patch[k]);
  if (!changed) return items;
  const next = items.slice();
  next[i] = { ...current, ...patch, id };
  return next;
}

/** Patches the item with this id (node, connector, zone or text). The id cannot change. */
export function updateItem(d: Diagram, id: string, patch: ItemPatch): Diagram {
  const { id: _ignored, ...rest } = patch as { id?: string };
  const nodes = patchIn(d.nodes, id, rest as Partial<DiagramNode>);
  if (nodes) return nodes === d.nodes ? d : { ...d, nodes };
  const connectors = patchIn(d.connectors, id, rest as Partial<Connector>);
  if (connectors) return connectors === d.connectors ? d : { ...d, connectors };
  const zones = patchIn(d.zones, id, rest as Partial<Zone>);
  if (zones) return zones === d.zones ? d : { ...d, zones };
  const texts = patchIn(d.texts, id, rest as Partial<TextLabel>);
  if (texts) return texts === d.texts ? d : { ...d, texts };
  return d;
}

export function addConnector(
  d: Diagram,
  fromNodeId: string,
  toNodeId: string,
): { diagram: Diagram; id: string } | null {
  if (fromNodeId === toNodeId) return null;
  const has = (id: string) => d.nodes.some((n) => n.id === id);
  if (!has(fromNodeId) || !has(toNodeId)) return null;
  const connector: Connector = {
    id: newId(),
    from: { nodeId: fromNodeId },
    to: { nodeId: toNodeId },
    waypoints: [],
    style: "solid",
    flow: "none",
  };
  return { diagram: { ...d, connectors: [...d.connectors, connector] }, id: connector.id };
}

/** The connector with this id and its two nodes' footprints, or null if any is missing. */
function connectorEnds(d: Diagram, ctx: CommandCtx, id: string) {
  const c = d.connectors.find((x) => x.id === id);
  const from = c && d.nodes.find((n) => n.id === c.from.nodeId);
  const to = c && d.nodes.find((n) => n.id === c.to.nodeId);
  return c && from && to ? { c, from: nodeFootprint(from, ctx), to: nodeFootprint(to, ctx) } : null;
}

const withWaypoints = (d: Diagram, id: string, waypoints: Tile[]): Diagram => ({
  ...d,
  connectors: d.connectors.map((c) => (c.id === id ? { ...c, waypoints } : c)),
});

/** Adds a bend at `tile`, ordered along the route by the leg nearest the tile's centre. */
export function addWaypoint(d: Diagram, ctx: CommandCtx, connectorId: string, tile: Tile): Diagram | null {
  const ends = connectorEnds(d, ctx, connectorId);
  if (!ends) return null;
  const at = waypointInsertIndex(ends.from, ends.to, ends.c.waypoints, { x: tile.x + 0.5, y: tile.y + 0.5 });
  return withWaypoints(d, connectorId, [...ends.c.waypoints.slice(0, at), tile, ...ends.c.waypoints.slice(at)]);
}

export function moveWaypoint(d: Diagram, connectorId: string, index: number, tile: Tile): Diagram | null {
  const c = d.connectors.find((x) => x.id === connectorId);
  const current = c?.waypoints[index];
  if (!c || !current) return null;
  if (current.x === tile.x && current.y === tile.y) return d;
  return withWaypoints(d, connectorId, c.waypoints.map((w, i) => (i === index ? tile : w)));
}

export function removeWaypoint(d: Diagram, connectorId: string, index: number): Diagram | null {
  const c = d.connectors.find((x) => x.id === connectorId);
  if (!c || index < 0 || index >= c.waypoints.length) return null;
  return withWaypoints(d, connectorId, c.waypoints.filter((_, i) => i !== index));
}

export function addZone(d: Diagram, from: Tile, to: Tile): { diagram: Diagram; id: string } {
  const zone: Zone = { id: newId(), from, to, tone: "neutral" };
  return { diagram: { ...d, zones: [...d.zones, zone] }, id: zone.id };
}

export function addText(
  d: Diagram,
  tile: Tile,
  text: string,
): { diagram: Diagram; id: string } {
  const label: TextLabel = { id: newId(), tile, text, size: "m" };
  return { diagram: { ...d, texts: [...d.texts, label] }, id: label.id };
}

export function setTitle(d: Diagram, title: string): Diagram {
  return title === d.title ? d : { ...d, title };
}

export function setSettings(d: Diagram, patch: Partial<Diagram["settings"]>): Diagram {
  const changed = (Object.keys(patch) as (keyof Diagram["settings"])[]).some(
    (k) => patch[k] !== undefined && patch[k] !== d.settings[k],
  );
  return changed ? { ...d, settings: { ...d.settings, ...patch } } : d;
}

export function embedUserIcon(d: Diagram, icon: UserIcon): Diagram {
  return d.userIcons.some((u) => u.id === icon.id)
    ? d
    : { ...d, userIcons: [...d.userIcons, icon] };
}

function sameUserIcon(a: UserIcon, b: UserIcon): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.svgDataUrl === b.svgDataUrl &&
    a.footprint.w === b.footprint.w &&
    a.footprint.h === b.footprint.h &&
    a.calibration.scale === b.calibration.scale &&
    a.calibration.dx === b.calibration.dx &&
    a.calibration.dy === b.calibration.dy
  );
}

/**
 * Updates an embedded user icon (or embeds it if missing). Refuses (returns null) if changing
 * its footprint would cause any node using it to overlap another node; returns the same
 * diagram reference if unchanged.
 */
export function updateUserIcon(d: Diagram, ctx: CommandCtx, icon: UserIcon): Diagram | null {
  const idx = d.userIcons.findIndex((u) => u.id === icon.id);
  const current = idx >= 0 ? d.userIcons[idx] : undefined;
  if (current && sameUserIcon(current, icon)) return d;

  const targetIconId = `user/${icon.id}`;
  const footprintChanged =
    !current || current.footprint.w !== icon.footprint.w || current.footprint.h !== icon.footprint.h;

  if (footprintChanged) {
    const nextCtx: CommandCtx = {
      footprintOf: (id) => (id === targetIconId ? icon.footprint : ctx.footprintOf(id)),
    };
    for (let i = 0; i < d.nodes.length; i++) {
      const n = d.nodes[i]!;
      if (n.iconId !== targetIconId) continue;
      const fp = nodeFootprint(n, nextCtx);
      for (let j = 0; j < d.nodes.length; j++) {
        if (i === j) continue;
        if (footprintsOverlap(fp, nodeFootprint(d.nodes[j]!, nextCtx))) return null;
      }
    }
  }

  const userIcons =
    idx >= 0
      ? d.userIcons.map((u, i) => (i === idx ? icon : u))
      : [...d.userIcons, icon];
  return { ...d, userIcons };
}
