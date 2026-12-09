import { describe, expect, it } from "vitest";
import {
  addConnector,
  addNode,
  addWaypoint,
  addText,
  addZone,
  deleteItems,
  duplicateItems,
  embedUserIcon,
  moveItems,
  moveWaypoint,
  nodeFootprint,
  removeWaypoint,
  setSettings,
  setTitle,
  updateItem,
  updateUserIcon,
  type CommandCtx,
} from "../commands";
import { commit, createHistory, undo } from "../history";
import { createDiagram, type Diagram, type DiagramNode, type UserIcon } from "../model";

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

const ctx: CommandCtx = {
  footprintOf: (iconId) => (iconId === "big" ? { w: 2, h: 2 } : { w: 1, h: 1 }),
};

function node(id: string, x: number, y: number, iconId = "small"): DiagramNode {
  return { id, iconId, tile: { x, y }, intensity: 0.5, play: false };
}

function fixture(partial: Partial<Diagram> = {}): Diagram {
  return deepFreeze({ ...createDiagram("t"), ...partial });
}

describe("addNode", () => {
  it("adds a node with a fresh id", () => {
    const d = fixture();
    const r = addNode(d, ctx, { iconId: "small", tile: { x: 3, y: 4 }, label: "db" });
    expect(r).not.toBeNull();
    expect(r!.diagram.nodes).toHaveLength(1);
    expect(r!.diagram.nodes[0]).toMatchObject({ id: r!.id, tile: { x: 3, y: 4 }, label: "db" });
    expect(d.nodes).toHaveLength(0);
  });

  it("creates nodes with intensity 0.5 and play off", () => {
    const r = addNode(fixture(), ctx, { iconId: "small", tile: { x: 0, y: 0 } });
    expect(r!.diagram.nodes[0]).toMatchObject({ intensity: 0.5, play: false });
  });

  it("returns null on an occupied footprint", () => {
    const d = fixture({ nodes: [node("a", 0, 0, "big")] });
    expect(addNode(d, ctx, { iconId: "small", tile: { x: 1, y: 1 } })).toBeNull();
  });

  it("allows touching edges", () => {
    const d = fixture({ nodes: [node("a", 0, 0, "big")] });
    expect(addNode(d, ctx, { iconId: "small", tile: { x: 2, y: 0 } })).not.toBeNull();
  });
});

describe("nodeFootprint", () => {
  it("combines tile and icon footprint", () => {
    expect(nodeFootprint(node("a", 5, 6, "big"), ctx)).toEqual({
      tile: { x: 5, y: 6 },
      size: { w: 2, h: 2 },
    });
  });
});

describe("moveItems", () => {
  it("moves two adjacent nodes together by (+1,0)", () => {
    const d = fixture({ nodes: [node("a", 0, 0), node("b", 1, 0)] });
    const r = moveItems(d, ctx, ["a", "b"], { x: 1, y: 0 });
    expect(r).not.toBeNull();
    expect(r!.nodes.map((n) => n.tile)).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ]);
  });

  it("returns null when a node would land on one not moving", () => {
    const d = fixture({ nodes: [node("a", 0, 0), node("b", 1, 0)] });
    expect(moveItems(d, ctx, ["a"], { x: 1, y: 0 })).toBeNull();
  });

  it("moves zones by both corners and texts by tile", () => {
    const d = addText(addZone(fixture(), { x: 0, y: 0 }, { x: 2, y: 2 }).diagram, { x: 5, y: 5 }, "hi")
      .diagram;
    const [z] = d.zones;
    const [t] = d.texts;
    const r = moveItems(deepFreeze(d), ctx, [z.id, t.id], { x: 1, y: -1 })!;
    expect(r.zones[0]).toMatchObject({ from: { x: 1, y: -1 }, to: { x: 3, y: 1 } });
    expect(r.texts[0].tile).toEqual({ x: 6, y: 4 });
  });

  it("moves waypoints only when both endpoint nodes move", () => {
    const base = fixture({ nodes: [node("a", 0, 0), node("b", 4, 0), node("c", 8, 0)] });
    const withConn = addConnector(base, "a", "b")!;
    const conn = { ...withConn.diagram.connectors[0], waypoints: [{ x: 2, y: 3 }] };
    const d = deepFreeze({ ...withConn.diagram, connectors: [conn] });
    const both = moveItems(d, ctx, ["a", "b"], { x: 0, y: 1 })!;
    expect(both.connectors[0].waypoints).toEqual([{ x: 2, y: 4 }]);
    const one = moveItems(d, ctx, ["a"], { x: 0, y: 1 })!;
    expect(one.connectors[0].waypoints).toEqual([{ x: 2, y: 3 }]);
  });

  it("returns the same reference when nothing changes", () => {
    const d = fixture({ nodes: [node("a", 0, 0)] });
    expect(moveItems(d, ctx, ["a"], { x: 0, y: 0 })).toBe(d);
    expect(moveItems(d, ctx, ["nope"], { x: 1, y: 0 })).toBe(d);
  });
});

describe("deleteItems", () => {
  function threeNodes() {
    let d = fixture({ nodes: [node("a", 0, 0), node("b", 3, 0), node("c", 6, 0)] });
    d = deepFreeze(addConnector(d, "a", "b")!.diagram);
    d = deepFreeze(addConnector(d, "b", "c")!.diagram);
    return d;
  }

  it("removes a node and both its connectors; undo restores them", () => {
    const d = threeNodes();
    const next = deleteItems(d, ["b"]);
    expect(next.nodes.map((n) => n.id)).toEqual(["a", "c"]);
    expect(next.connectors).toHaveLength(0);
    const h = undo(commit(createHistory(d), next));
    expect(h.present.nodes).toHaveLength(3);
    expect(h.present.connectors).toHaveLength(2);
  });

  it("removes connectors, zones and texts by id", () => {
    const d = threeNodes();
    const cid = d.connectors[0].id;
    expect(deleteItems(d, [cid]).connectors).toHaveLength(1);
    const z = addZone(d, { x: 0, y: 0 }, { x: 1, y: 1 });
    expect(deleteItems(deepFreeze(z.diagram), [z.id]).zones).toHaveLength(0);
  });

  it("returns the same reference when nothing matches", () => {
    const d = threeNodes();
    expect(deleteItems(d, ["nope"])).toBe(d);
  });
});

describe("duplicateItems", () => {
  it("places the copy at (+2,+2) when free", () => {
    const d = fixture({ nodes: [node("a", 0, 0)] });
    const r = duplicateItems(d, ctx, ["a"]);
    expect(r.ids).toHaveLength(1);
    const copy = r.diagram.nodes.find((n) => n.id === r.ids[0])!;
    expect(copy.tile).toEqual({ x: 2, y: 2 });
    expect(copy.id).not.toBe("a");
  });

  it("falls back deterministically to the nearest free tile in rings", () => {
    // (2,2) is occupied; ring 1 scans top row first: (1,1) is free.
    const d = fixture({ nodes: [node("a", 0, 0), node("blocker", 2, 2)] });
    const r = duplicateItems(d, ctx, ["a"]);
    const copy = r.diagram.nodes.find((n) => n.id === r.ids[0])!;
    expect(copy.tile).toEqual({ x: 1, y: 1 });
  });

  it("does not collide with other copies from the same call", () => {
    const d = fixture({ nodes: [node("a", 0, 0), node("b", 1, 0)] });
    const r = duplicateItems(d, ctx, ["a", "b"]);
    const copies = r.diagram.nodes.filter((n) => r.ids.includes(n.id));
    expect(copies).toHaveLength(2);
    expect(copies[0].tile).toEqual({ x: 2, y: 2 });
    expect(copies[1].tile).toEqual({ x: 3, y: 2 });
  });

  it("skips a node when nothing is free within radius 50", () => {
    // A 105x105 block of 1x1 nodes covers every tile within radius 50 of (2,2).
    const nodes: DiagramNode[] = [node("a", 0, 0)];
    for (let x = -48; x <= 52; x++)
      for (let y = -48; y <= 52; y++) if (x !== 0 || y !== 0) nodes.push(node(`n${x}_${y}`, x, y));
    const d = fixture({ nodes });
    const r = duplicateItems(d, ctx, ["a"]);
    expect(r.ids).toEqual([]);
    expect(r.diagram).toBe(d);
  });

  it("copies connectors between duplicated nodes, re-pointed to the copies", () => {
    let d = fixture({ nodes: [node("a", 0, 0), node("b", 3, 0), node("c", 9, 9)] });
    d = deepFreeze(addConnector(d, "a", "b")!.diagram);
    d = deepFreeze(addConnector(d, "b", "c")!.diagram);
    const r = duplicateItems(d, ctx, ["a", "b"]);
    expect(r.diagram.connectors).toHaveLength(3);
    const copyIds = r.ids;
    const newConn = r.diagram.connectors.find((c) => copyIds.includes(c.id))!;
    const [ca, cb] = r.ids.filter((id) => r.diagram.nodes.some((n) => n.id === id));
    expect(newConn.from.nodeId).toBe(ca);
    expect(newConn.to.nodeId).toBe(cb);
  });

  it("copies zones and texts offset by (+2,+2)", () => {
    const z = addZone(fixture(), { x: 0, y: 0 }, { x: 1, y: 1 });
    const t = addText(deepFreeze(z.diagram), { x: 5, y: 5 }, "hi");
    const d = deepFreeze(t.diagram);
    const r = duplicateItems(d, ctx, [z.id, t.id]);
    expect(r.diagram.zones[1]).toMatchObject({ from: { x: 2, y: 2 }, to: { x: 3, y: 3 } });
    expect(r.diagram.texts[1]).toMatchObject({ tile: { x: 7, y: 7 }, text: "hi" });
    expect(r.ids).toHaveLength(2);
  });

  it("returns the same reference when nothing is duplicated", () => {
    const d = fixture({ nodes: [node("a", 0, 0)] });
    const r = duplicateItems(d, ctx, ["nope"]);
    expect(r.diagram).toBe(d);
    expect(r.ids).toEqual([]);
  });
});

describe("updateItem", () => {
  it("patches a node but never its id", () => {
    const d = fixture({ nodes: [node("a", 0, 0)] });
    const next = updateItem(d, "a", { label: "x", id: "evil" } as Partial<DiagramNode>);
    expect(next.nodes[0]).toMatchObject({ id: "a", label: "x" });
    expect(d.nodes[0].label).toBeUndefined();
  });

  it("patches connectors, zones and texts", () => {
    let d = fixture({ nodes: [node("a", 0, 0), node("b", 3, 0)] });
    const c = addConnector(d, "a", "b")!;
    const z = addZone(deepFreeze(c.diagram), { x: 0, y: 0 }, { x: 1, y: 1 });
    const t = addText(deepFreeze(z.diagram), { x: 0, y: 0 }, "t");
    d = deepFreeze(t.diagram);
    expect(updateItem(d, c.id, { style: "dashed" }).connectors[0].style).toBe("dashed");
    expect(updateItem(d, z.id, { tone: "accent" }).zones[0].tone).toBe("accent");
    expect(updateItem(d, t.id, { text: "u" }).texts[0].text).toBe("u");
  });

  it("returns the same reference for an unknown id or an unchanged patch", () => {
    const d = fixture({ nodes: [node("a", 0, 0)] });
    expect(updateItem(d, "nope", { label: "x" })).toBe(d);
    expect(updateItem(d, "a", { intensity: 0.5 })).toBe(d);
  });
});

describe("addConnector", () => {
  it("creates a connector with defaults", () => {
    const d = fixture({ nodes: [node("a", 0, 0), node("b", 3, 0)] });
    const r = addConnector(d, "a", "b")!;
    expect(r.diagram.connectors[0]).toEqual({
      id: r.id,
      from: { nodeId: "a" },
      to: { nodeId: "b" },
      waypoints: [],
      style: "solid",
      flow: "none",
    });
  });

  it("returns null for the same node or a missing node", () => {
    const d = fixture({ nodes: [node("a", 0, 0)] });
    expect(addConnector(d, "a", "a")).toBeNull();
    expect(addConnector(d, "a", "zzz")).toBeNull();
    expect(addConnector(d, "zzz", "a")).toBeNull();
  });
});

describe("connector waypoints", () => {
  // Footprints are 1x1 here: a centre (0.5, 0.5), b centre (10.5, 0.5).
  const withConnector = (waypoints: { x: number; y: number }[] = []) =>
    fixture({
      nodes: [node("a", 0, 0), node("b", 10, 0)],
      connectors: [
        { id: "c", from: { nodeId: "a" }, to: { nodeId: "b" }, waypoints, style: "solid", flow: "none" },
      ],
    });

  it("addWaypoint inserts the tile on the leg nearest to it", () => {
    const first = addWaypoint(withConnector(), ctx, "c", { x: 4, y: 3 })!;
    expect(first.connectors[0].waypoints).toEqual([{ x: 4, y: 3 }]);
    // On the leg from the first waypoint to the target.
    const second = addWaypoint(first, ctx, "c", { x: 9, y: 2 })!;
    expect(second.connectors[0].waypoints).toEqual([
      { x: 4, y: 3 },
      { x: 9, y: 2 },
    ]);
    // Back near the source: goes first.
    const third = addWaypoint(second, ctx, "c", { x: 2, y: 0 })!;
    expect(third.connectors[0].waypoints[0]).toEqual({ x: 2, y: 0 });
    expect(third.connectors[0].waypoints).toHaveLength(3);
  });

  it("addWaypoint refuses a missing connector or one whose node is gone", () => {
    expect(addWaypoint(withConnector(), ctx, "zzz", { x: 1, y: 1 })).toBeNull();
    const orphan = fixture({
      nodes: [node("a", 0, 0)],
      connectors: withConnector().connectors,
    });
    expect(addWaypoint(orphan, ctx, "c", { x: 1, y: 1 })).toBeNull();
  });

  it("moveWaypoint replaces one waypoint; the same tile changes nothing", () => {
    const d = withConnector([
      { x: 2, y: 2 },
      { x: 5, y: 2 },
    ]);
    const moved = moveWaypoint(d, "c", 1, { x: 6, y: 4 })!;
    expect(moved.connectors[0].waypoints).toEqual([
      { x: 2, y: 2 },
      { x: 6, y: 4 },
    ]);
    expect(moveWaypoint(d, "c", 1, { x: 5, y: 2 })).toBe(d);
    expect(moveWaypoint(d, "c", 2, { x: 6, y: 4 })).toBeNull();
    expect(moveWaypoint(d, "zzz", 0, { x: 6, y: 4 })).toBeNull();
  });

  it("removeWaypoint drops one waypoint and keeps the connector", () => {
    const d = withConnector([
      { x: 2, y: 2 },
      { x: 5, y: 2 },
    ]);
    const r = removeWaypoint(d, "c", 0)!;
    expect(r.connectors[0].waypoints).toEqual([{ x: 5, y: 2 }]);
    expect(removeWaypoint(d, "c", 5)).toBeNull();
  });
});

describe("addZone, addText, setTitle, setSettings, embedUserIcon", () => {
  it("adds a zone and a text", () => {
    const z = addZone(fixture(), { x: 0, y: 0 }, { x: 3, y: 2 });
    expect(z.diagram.zones[0]).toMatchObject({ id: z.id, from: { x: 0, y: 0 }, to: { x: 3, y: 2 } });
    const t = addText(fixture(), { x: 1, y: 1 }, "hello");
    expect(t.diagram.texts[0]).toMatchObject({ id: t.id, text: "hello", tile: { x: 1, y: 1 } });
  });

  it("sets the title; same title is a no-op", () => {
    const d = fixture();
    expect(setTitle(d, "new").title).toBe("new");
    expect(setTitle(d, d.title)).toBe(d);
  });

  it("merges settings; an unchanged patch is a no-op", () => {
    const d = fixture();
    const next = setSettings(d, { theme: "dark" });
    expect(next.settings).toEqual({ theme: "dark", stillAll: false });
    expect(d.settings.theme).toBe("auto");
    expect(setSettings(d, { theme: "auto" })).toBe(d);
  });

  it("embeds a user icon once", () => {
    const icon: UserIcon = deepFreeze({
      id: "u1",
      name: "mine",
      svgDataUrl: "data:image/svg+xml,<svg/>",
      footprint: { w: 1, h: 1 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    });
    const d = fixture();
    const once = embedUserIcon(d, icon);
    expect(once.userIcons).toEqual([icon]);
    expect(embedUserIcon(deepFreeze(once), icon)).toBe(once);
  });

  it("updates an embedded user icon, returns same reference on no-op, and refuses footprint overlaps", () => {
    const icon: UserIcon = deepFreeze({
      id: "u1",
      name: "mine",
      svgDataUrl: "data:image/svg+xml,<svg/>",
      footprint: { w: 1, h: 1 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    });
    const base = embedUserIcon(
      {
        ...fixture(),
        nodes: [
          { id: "n1", iconId: "user/u1", tile: { x: 0, y: 0 }, intensity: 0.5, play: false },
          { id: "n2", iconId: "small", tile: { x: 1, y: 0 }, intensity: 0.5, play: false },
        ],
      },
      icon,
    );

    // No-op returns same reference.
    expect(updateUserIcon(deepFreeze(base), ctx, { ...icon })).toBe(base);

    // Calibration edit succeeds.
    const calibrated: UserIcon = { ...icon, calibration: { scale: 1.3, dx: 4, dy: -2 } };
    const updated = updateUserIcon(deepFreeze(base), ctx, calibrated);
    expect(updated).not.toBeNull();
    expect(updated!.userIcons[0]?.calibration).toEqual({ scale: 1.3, dx: 4, dy: -2 });

    // Growing footprint width to 2 would overlap n2 at (1, 0) → refused (null).
    const overlapping: UserIcon = { ...icon, footprint: { w: 2, h: 1 } };
    expect(updateUserIcon(deepFreeze(base), ctx, overlapping)).toBeNull();

    // Growing footprint height to 2 is free → accepted.
    const taller: UserIcon = { ...icon, footprint: { w: 1, h: 2 } };
    const resized = updateUserIcon(deepFreeze(base), ctx, taller);
    expect(resized).not.toBeNull();
    expect(resized!.userIcons[0]?.footprint).toEqual({ w: 1, h: 2 });
  });
});
