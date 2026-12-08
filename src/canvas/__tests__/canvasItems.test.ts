import { describe, expect, it } from "vitest";
import { createDiagram, type Diagram } from "../../core/model";
import { canvasItems, canvasItemsForIds, itemAtTarget, itemsInRect } from "../canvasItems";

// Unknown icons take the default 2x2 footprint.
const diagram: Diagram = {
  ...createDiagram("Test"),
  nodes: [
    { id: "a", iconId: "x/y", tile: { x: 0, y: 0 }, intensity: 0.5, play: false },
    { id: "b", iconId: "x/y", tile: { x: 4, y: 0 }, intensity: 0.5, play: false },
  ],
};

describe("canvasItems", () => {
  it("lists every node, zone, and text label with its footprint", () => {
    const rich: Diagram = {
      ...diagram,
      zones: [{ id: "z", from: { x: 0, y: 0 }, to: { x: 4, y: 3 }, tone: "neutral" }],
      texts: [{ id: "t", tile: { x: 2, y: 1 }, text: "VPC", size: "m" }],
    };
    expect(canvasItems(rich)).toEqual([
      { id: "a", kind: "node", footprint: { tile: { x: 0, y: 0 }, size: { w: 2, h: 2 } } },
      { id: "b", kind: "node", footprint: { tile: { x: 4, y: 0 }, size: { w: 2, h: 2 } } },
      { id: "z", kind: "zone", footprint: { tile: { x: 0, y: 0 }, size: { w: 4, h: 3 } } },
      { id: "t", kind: "text", footprint: { tile: { x: 2, y: 1 }, size: { w: 1, h: 1 } } },
    ]);
  });

  it("canvasItemsForIds returns only the requested items", () => {
    const rich: Diagram = {
      ...diagram,
      zones: [{ id: "z", from: { x: 0, y: 0 }, to: { x: 4, y: 3 }, tone: "neutral" }],
      texts: [{ id: "t", tile: { x: 2, y: 1 }, text: "VPC", size: "m" }],
    };
    expect(canvasItemsForIds(rich, new Set(["z", "t"]))).toEqual([
      { id: "z", kind: "zone", footprint: { tile: { x: 0, y: 0 }, size: { w: 4, h: 3 } } },
      { id: "t", kind: "text", footprint: { tile: { x: 2, y: 1 }, size: { w: 1, h: 1 } } },
    ]);
    expect(canvasItemsForIds(rich, new Set())).toEqual([]);
  });
});

describe("connectors", () => {
  it("are not listed as footprint items, so a marquee never takes them", () => {
    const d: Diagram = {
      ...diagram,
      connectors: [{ id: "c", from: { nodeId: "a" }, to: { nodeId: "b" }, waypoints: [], style: "solid", flow: "none" }],
    };
    expect(canvasItems(d).map((i) => i.id)).toEqual(["a", "b"]);
    expect(itemsInRect(d, { left: -1000, top: -1000, right: 1000, bottom: 1000 })).toEqual(["a", "b"]);
  });
});

describe("itemsInRect", () => {
  // Footprint centres on screen: a (1,1) -> (0, 64); b (5,1) -> (256, 192).
  it("takes items whose footprint centre is inside, edges included", () => {
    expect(itemsInRect(diagram, { left: -10, top: 0, right: 10, bottom: 100 })).toEqual(["a"]);
    expect(itemsInRect(diagram, { left: -10, top: 0, right: 300, bottom: 200 })).toEqual(["a", "b"]);
    expect(itemsInRect(diagram, { left: 256, top: 192, right: 400, bottom: 300 })).toEqual(["b"]);
  });

  it("ignores items the rectangle only touches the footprint of", () => {
    // Overlaps a's diamond (top corner at 0,0) but not its centre.
    expect(itemsInRect(diagram, { left: -5, top: -5, right: 5, bottom: 30 })).toEqual([]);
  });

  it("includes zones and text labels whose centres fall inside", () => {
    // Zone (0,0)->(4,3) centre is (2, 1.5) -> screen (32, 112); text (2,1) centre is (2.5, 1.5) -> screen (64, 128).
    const d: Diagram = {
      ...createDiagram("Test"),
      zones: [{ id: "z", from: { x: 0, y: 0 }, to: { x: 4, y: 3 }, tone: "neutral" }],
      texts: [{ id: "t", tile: { x: 2, y: 1 }, text: "VPC", size: "m" }],
    };
    expect(itemsInRect(d, { left: 20, top: 100, right: 80, bottom: 140 })).toEqual(["z", "t"]);
    expect(itemsInRect(d, { left: 20, top: 100, right: 40, bottom: 120 })).toEqual(["z"]);
  });
});

describe("itemAtTarget", () => {
  it("finds the node element around a hit target", () => {
    const host = document.createElement("div");
    host.innerHTML = `<div data-node-id="a"><svg><polygon id="p"></polygon></svg></div><span id="s"></span>`;
    expect(itemAtTarget(host.querySelector("polygon"))).toEqual({ id: "a", kind: "node" });
    expect(itemAtTarget(host.querySelector("#s"))).toBeNull();
    expect(itemAtTarget(null)).toBeNull();
  });

  it("finds a connector by its hit path, not by the visible path", () => {
    const host = document.createElement("div");
    host.innerHTML = `<svg><path id="v" data-connector-id="c"></path><path id="h" data-connector-hit="c"></path></svg>`;
    expect(itemAtTarget(host.querySelector("#h"))).toEqual({ id: "c", kind: "connector" });
    expect(itemAtTarget(host.querySelector("#v"))).toBeNull();
  });

  it("finds zones and text labels", () => {
    const host = document.createElement("div");
    host.innerHTML = `
      <div data-zone-id="z"><svg><polygon id="zp"></polygon></svg></div>
      <div data-text-id="t"><span id="ts">VPC</span></div>
    `;
    expect(itemAtTarget(host.querySelector("#zp"))).toEqual({ id: "z", kind: "zone" });
    expect(itemAtTarget(host.querySelector("#ts"))).toEqual({ id: "t", kind: "text" });
  });
});
