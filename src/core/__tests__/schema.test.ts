import { describe, expect, it } from "vitest";
import { createDiagram, newId, type Connector, type DiagramNode } from "../model";
import { loadDiagram, migrate } from "../schema";

const node = (id: string, iconId = "figure/server"): DiagramNode => ({
  id,
  iconId,
  tile: { x: 0, y: 0 },
  intensity: 0.5,
  play: false,
});
const connector = (id: string, from: string, to: string): Connector => ({
  id,
  from: { nodeId: from },
  to: { nodeId: to },
  waypoints: [],
  style: "solid",
  flow: "none",
});
const roundTrip = (d: unknown) => JSON.parse(JSON.stringify(d));

describe("createDiagram / newId", () => {
  it("creates an empty v1 diagram", () => {
    const d = createDiagram("t");
    expect(d.schemaVersion).toBe(1);
    expect(d.title).toBe("t");
    expect(d.nodes).toEqual([]);
    expect(d.settings).toEqual({ theme: "auto", stillAll: false });
    expect(d.view).toEqual({ panX: 0, panY: 0, zoom: 1 });
  });

  it("generates distinct ids", () => {
    expect(newId()).not.toBe(newId());
  });
});

describe("loadDiagram", () => {
  it("round-trips an empty diagram", () => {
    const d = createDiagram("t");
    const r = loadDiagram(roundTrip(d));
    expect(r).toEqual({ ok: true, diagram: d, warnings: [] });
  });

  it("round-trips a populated diagram", () => {
    const d = createDiagram("t");
    d.nodes = [node("a"), node("b")];
    d.connectors = [connector("c", "a", "b")];
    d.zones = [{ id: "z", from: { x: 0, y: 0 }, to: { x: 2, y: 2 }, tone: "neutral" }];
    d.texts = [{ id: "t1", tile: { x: 1, y: 1 }, text: "hi", size: "m" }];
    const r = loadDiagram(roundTrip(d));
    expect(r).toEqual({ ok: true, diagram: d, warnings: [] });
  });

  it("drops a connector pointing at a missing node, with one warning", () => {
    const d = createDiagram("t");
    d.nodes = [node("a")];
    d.connectors = [connector("c", "a", "missing")];
    const r = loadDiagram(roundTrip(d));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.diagram.connectors).toEqual([]);
    expect(r.diagram.nodes).toHaveLength(1);
    expect(r.warnings).toEqual(["Removed connector c: it pointed at a missing node."]);
  });

  it("rejects two nodes sharing an id", () => {
    const d = createDiagram("t");
    d.nodes = [node("a"), node("a")];
    const r = loadDiagram(roundTrip(d));
    expect(r.ok).toBe(false);
  });

  it("rejects ids duplicated across item kinds", () => {
    const d = createDiagram("t");
    d.nodes = [node("a")];
    d.texts = [{ id: "a", tile: { x: 0, y: 0 }, text: "x", size: "s" }];
    expect(loadDiagram(roundTrip(d)).ok).toBe(false);
  });

  it("rejects duplicate userIcons ids with a clear error", () => {
    const d = createDiagram("t");
    d.userIcons = [
      {
        id: "dup",
        name: "First",
        svgDataUrl: "data:image/svg+xml;base64,PHN2Zy8+",
        footprint: { w: 2, h: 2 },
        calibration: { scale: 1, dx: 0, dy: 0 },
      },
      {
        id: "dup",
        name: "Second",
        svgDataUrl: "data:image/svg+xml;base64,PHN2Zz48cmVjdC8+PC9zdmc+",
        footprint: { w: 1, h: 1 },
        calibration: { scale: 1, dx: 0, dy: 0 },
      },
    ];
    const r = loadDiagram(roundTrip(d));
    expect(r).toEqual({ ok: false, error: 'Duplicate user icon id "dup" in diagram.' });
  });

  it("keeps a node with an unknown icon id unchanged", () => {
    const d = createDiagram("t");
    d.nodes = [node("a", "gone/x")];
    const r = loadDiagram(roundTrip(d));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.diagram.nodes[0]?.iconId).toBe("gone/x");
    expect(r.warnings).toEqual([]);
  });

  it("rejects a newer schemaVersion", () => {
    const r = loadDiagram({ ...roundTrip(createDiagram("t")), schemaVersion: 2 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/newer version/i);
  });

  it("rejects malformed input without throwing", () => {
    expect(loadDiagram(null).ok).toBe(false);
    expect(loadDiagram({ schemaVersion: 1 }).ok).toBe(false);
  });
});

describe("migrate", () => {
  it("is the identity for v1", () => {
    const raw = { schemaVersion: 1, x: 1 };
    expect(migrate(raw)).toBe(raw);
  });

  it("throws on a newer version", () => {
    expect(() => migrate({ schemaVersion: 2 })).toThrow(/newer version/i);
  });
});
