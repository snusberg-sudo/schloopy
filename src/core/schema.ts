import { z } from "zod";
import type { Diagram } from "./model";

const num = z.number().finite();
const tile = z.object({ x: num, y: num });

const calibration = z.object({ scale: num, dx: num, dy: num });

const node = z.object({
  id: z.string(),
  iconId: z.string(),
  tile,
  label: z.string().optional(),
  description: z.string().optional(),
  intensity: num,
  play: z.boolean(),
});

const connector = z.object({
  id: z.string(),
  from: z.object({ nodeId: z.string() }),
  to: z.object({ nodeId: z.string() }),
  waypoints: z.array(tile),
  style: z.enum(["solid", "dashed"]),
  flow: z.enum(["none", "forward", "backward"]),
  label: z.string().optional(),
});

const zone = z.object({
  id: z.string(),
  from: tile,
  to: tile,
  label: z.string().optional(),
  tone: z.enum(["neutral", "accent"]),
});

const textLabel = z.object({
  id: z.string(),
  tile,
  text: z.string(),
  size: z.enum(["s", "m", "l"]),
});

const userIcon = z.object({
  id: z.string(),
  name: z.string(),
  svgDataUrl: z.string(),
  footprint: z.object({ w: num, h: num }),
  calibration,
});

export const DiagramSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  title: z.string(),
  nodes: z.array(node),
  connectors: z.array(connector),
  zones: z.array(zone),
  texts: z.array(textLabel),
  userIcons: z.array(userIcon),
  settings: z.object({
    theme: z.enum(["light", "dark", "auto"]),
    stillAll: z.boolean(),
  }),
  view: z.object({ panX: num, panY: num, zoom: num }),
});

export type LoadResult =
  | { ok: true; diagram: Diagram; warnings: string[] }
  | { ok: false; error: string };

const NEWER_VERSION_ERROR =
  "This file was saved by a newer version of Schloopy and cannot be opened.";

/** Upgrade raw data to the current schema version. Identity for v1. */
export function migrate(raw: unknown): unknown {
  if (typeof raw === "object" && raw !== null && "schemaVersion" in raw) {
    const v = (raw as { schemaVersion: unknown }).schemaVersion;
    if (typeof v === "number" && v > 1) throw new Error(NEWER_VERSION_ERROR);
  }
  return raw;
}

export function loadDiagram(raw: unknown): LoadResult {
  let migrated: unknown;
  try {
    migrated = migrate(raw);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  const parsed = DiagramSchema.safeParse(migrated);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue && issue.path.length > 0 ? ` at ${issue.path.join(".")}` : "";
    return { ok: false, error: `Not a valid Schloopy diagram${where}: ${issue?.message ?? "unknown error"}` };
  }
  const diagram: Diagram = parsed.data;

  const seen = new Set<string>();
  const items = [...diagram.nodes, ...diagram.connectors, ...diagram.zones, ...diagram.texts];
  for (const { id } of items) {
    if (seen.has(id)) return { ok: false, error: `Duplicate id "${id}" in diagram.` };
    seen.add(id);
  }

  const seenUserIcons = new Set<string>();
  for (const u of diagram.userIcons) {
    if (seenUserIcons.has(u.id)) {
      return { ok: false, error: `Duplicate user icon id "${u.id}" in diagram.` };
    }
    seenUserIcons.add(u.id);
  }

  const nodeIds = new Set(diagram.nodes.map((n) => n.id));
  const warnings: string[] = [];
  const connectors = diagram.connectors.filter((c) => {
    if (nodeIds.has(c.from.nodeId) && nodeIds.has(c.to.nodeId)) return true;
    warnings.push(`Removed connector ${c.id}: it pointed at a missing node.`);
    return false;
  });

  return { ok: true, diagram: { ...diagram, connectors }, warnings };
}
