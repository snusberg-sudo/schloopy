import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addConnector, addNode, addText, addZone } from "../../core/commands";
import { createDiagram, type Diagram, type UserIcon } from "../../core/model";
import { hitDiamond, figureBox, labelAnchor } from "../../canvas/nodePlacement";
import { zoneFootprint } from "../../canvas/canvasItems";
import { registerIcons, unregisterIcon } from "../../icons/registry";
import type { IconDefinition } from "../../icons/types";
import { composeDiagramSvg } from "../composeSvg";

const SVG_NS = "http://www.w3.org/2000/svg";

function fakeAnimatedIcon(id: string): IconDefinition {
  return {
    id,
    name: "Router",
    pack: "hairline",
    tags: [],
    kind: "animated",
    footprint: { w: 2, h: 2 },
    calibration: { scale: 0.75, dx: 0, dy: 0 },
    mount() {
      return { update() {}, destroy() {} };
    },
  };
}

const injectedStyles: HTMLStyleElement[] = [];

function injectStyle(css: string): void {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
  injectedStyles.push(style);
}

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  document.documentElement.dataset.theme = "light";
  registerIcons([fakeAnimatedIcon("test/router")]);
});

afterEach(() => {
  unregisterIcon("test/router");
  for (const s of injectedStyles.splice(0)) s.remove();
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
});

describe("composeDiagramSvg", () => {
  it("computes exact viewBox = union bounds + 32 padding for a synthetic world with one zone and one text, and removes all class attributes", () => {
    let d = createDiagram("Zone and text");
    const zRes = addZone(d, { x: 0, y: 0 }, { x: 4, y: 3 });
    d = zRes.diagram;
    const tRes = addText(d, { x: 1, y: 1 }, "Core");
    d = tRes.diagram;

    const world = document.createElement("div");
    world.dataset.testid = "world";

    // Synthetic zone DOM with classes that must be stripped.
    const zoneWrap = document.createElement("div");
    zoneWrap.className = "zone";
    zoneWrap.dataset.zoneId = zRes.id;
    const zDiamond = hitDiamond(zoneFootprint({ from: { x: 0, y: 0 }, to: { x: 4, y: 3 } }));
    const zSvg = document.createElementNS(SVG_NS, "svg");
    zSvg.setAttribute("class", "zone__svg");
    const poly = document.createElementNS(SVG_NS, "polygon");
    poly.setAttribute("class", "zone__shape");
    poly.setAttribute("points", zDiamond.points);
    zSvg.appendChild(poly);
    zoneWrap.appendChild(zSvg);
    world.appendChild(zoneWrap);

    // Synthetic text DOM with classes that must be stripped.
    const textWrap = document.createElement("div");
    textWrap.className = "text-label";
    textWrap.dataset.textId = tRes.id;
    textWrap.dataset.size = "m";
    const span = document.createElement("span");
    span.className = "text-label__content";
    span.textContent = "Core";
    textWrap.appendChild(span);
    world.appendChild(textWrap);

    // Synthetic grid inside world just to prove grid is ignored.
    const grid = document.createElementNS(SVG_NS, "svg");
    grid.setAttribute("class", "grid-layer");
    grid.setAttribute("data-testid", "grid");
    world.appendChild(grid);

    const svg = composeDiagramSvg(world, d, { background: "transparent" });

    // Zone (0,0)->(4,3) hitDiamond: left=-192, top=0, width=448, height=224 -> [-192..256, 0..224].
    // Text at (1,1) centre (0,64) is strictly inside that box, so bounds + 32 => -224 -32 512 288.
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg.getAttribute("xmlns")).toBe(SVG_NS);
    expect(svg.getAttribute("viewBox")).toBe("-224 -32 512 288");
    expect(svg.getAttribute("width")).toBe("512");
    expect(svg.getAttribute("height")).toBe("288");

    expect(svg.hasAttribute("class")).toBe(false);
    expect(svg.querySelectorAll("[class]")).toHaveLength(0);
    expect(svg.querySelector('[data-testid="grid"]')).toBeNull();
    expect(svg.querySelectorAll("polygon")).toHaveLength(1);
    const texts = [...svg.querySelectorAll("text")];
    expect(texts).toHaveLength(1);
    expect(texts[0]?.textContent).toBe("Core");
  });

  it("expands bounds when free text extends outside the zone", () => {
    let d = createDiagram("Wide text");
    d = addZone(d, { x: 0, y: 0 }, { x: 2, y: 2 }).diagram;
    d = addText(d, { x: 6, y: 0 }, "Gateway").diagram;

    const world = document.createElement("div");
    const svg = composeDiagramSvg(world, d, { background: "transparent", padding: 32 });
    const viewBox = svg.getAttribute("viewBox")!.split(" ").map(Number);
    // Zone (0,0)->(2,2) spans x: -128..128, y: 0..128. Text at (6.5, 0.5) is at sx = 384, sy = 224.
    // Right edge must exceed 384 + 32 = 416, and bottom edge must exceed 224 + 32 = 256.
    const [minX, minY, width, height] = viewBox as [number, number, number, number];
    expect(minX).toBe(-160);
    expect(minY).toBe(-32);
    expect(minX + width).toBeGreaterThan(416);
    expect(minY + height).toBeGreaterThan(256);
    expect(svg.querySelectorAll("[class]")).toHaveLength(0);
  });

  it("adds a full-bleed ground background rect only when background is 'ground'", () => {
    const d = addZone(createDiagram("Bg"), { x: 0, y: 0 }, { x: 2, y: 2 }).diagram;
    const world = document.createElement("div");

    const transparentSvg = composeDiagramSvg(world, d, { background: "transparent" });
    expect(transparentSvg.querySelectorAll("rect")).toHaveLength(0);

    const groundSvg = composeDiagramSvg(world, d, { background: "ground" });
    const rects = [...groundSvg.querySelectorAll("rect")];
    expect(rects).toHaveLength(1);
    expect(rects[0]?.getAttribute("x")).toBe("-160");
    expect(rects[0]?.getAttribute("y")).toBe("-32");
    expect(rects[0]?.getAttribute("width")).toBe("320");
    expect(rects[0]?.getAttribute("height")).toBe("192");
    expect(rects[0]?.getAttribute("fill")).toBe("#ffffff");

    document.documentElement.dataset.theme = "dark";
    const darkSvg = composeDiagramSvg(world, d, { background: "ground" });
    expect(darkSvg.querySelector("rect")?.getAttribute("fill")).toBe("#08090a");
  });

  it("filters exported items when selectionIds is provided and computes bounds from selected items only", () => {
    const ctx = { footprintOf: () => ({ w: 2, h: 2 }) };
    let d = createDiagram("Scoped");
    const n1 = addNode(d, ctx, { iconId: "test/router", tile: { x: 0, y: 0 }, label: "Alpha" })!;
    d = n1.diagram;
    const n2 = addNode(d, ctx, { iconId: "test/router", tile: { x: 6, y: 0 }, label: "Beta" })!;
    d = n2.diagram;
    const c1 = addConnector(d, n1.id, n2.id)!;
    d = c1.diagram;
    const z1 = addZone(d, { x: -1, y: -1 }, { x: 9, y: 3 });
    d = z1.diagram;

    const world = document.createElement("div");
    const svg = composeDiagramSvg(world, d, {
      selectionIds: [n2.id],
      background: "transparent",
    });

    const texts = [...svg.querySelectorAll("text")].map((t) => t.textContent);
    expect(texts).toContain("Beta");
    expect(texts).not.toContain("Alpha");
    expect(svg.querySelectorAll("polygon")).toHaveLength(0);
    expect(svg.querySelectorAll("marker")).toHaveLength(0);

    // n2 figureBox is around sx = 384 (left = 234, right = 534); Alpha around sx = 0 must be outside bounds.
    const [minX] = svg.getAttribute("viewBox")!.split(" ").map(Number) as [number];
    expect(minX).toBeGreaterThan(150);
  });

  it("clones animated figure <svg> into a nested <svg> at figureBox, inlines computed styles, preserves defs masks, and strips classes", () => {
    injectStyle(`
      :root { --hl-hi: #232327; }
      .hi {
        stroke: var(--hl-hi);
        fill: none;
        stroke-width: 0.9px;
        stroke-dasharray: 1 3;
        stroke-linejoin: round;
        stroke-linecap: round;
        vector-effect: non-scaling-stroke;
        opacity: 0.85;
      }
      .sil { stroke: #a4a4ac; fill: #ffffff; }
    `);

    const ctx = { footprintOf: () => ({ w: 2, h: 2 }) };
    const n1 = addNode(createDiagram("Animated"), ctx, {
      iconId: "test/router",
      tile: { x: 0, y: 0 },
      label: "Router",
    })!;
    const d = n1.diagram;

    const world = document.createElement("div");
    const nodeEl = document.createElement("div");
    nodeEl.dataset.nodeId = n1.id;
    const host = document.createElement("div");
    host.dataset.figureHost = "";
    const figSvg = document.createElementNS(SVG_NS, "svg");
    figSvg.setAttribute("viewBox", "0 0 400 320");
    figSvg.setAttribute("class", "hairline-svg");

    const defs = document.createElementNS(SVG_NS, "defs");
    const mask = document.createElementNS(SVG_NS, "mask");
    mask.setAttribute("id", "hl-fd1");
    const maskRect = document.createElementNS(SVG_NS, "rect");
    maskRect.setAttribute("x", "0");
    maskRect.setAttribute("y", "0");
    maskRect.setAttribute("width", "400");
    maskRect.setAttribute("height", "320");
    maskRect.setAttribute("fill", "url(#hl-fd1g)");
    mask.appendChild(maskRect);
    defs.appendChild(mask);
    figSvg.appendChild(defs);

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("class", "hi");
    path.setAttribute("style", "stroke: var(--hl-hi);");
    path.setAttribute("d", "M 10 20 L 300 200");
    figSvg.appendChild(path);

    const sil = document.createElementNS(SVG_NS, "polygon");
    sil.setAttribute("class", "sil");
    sil.setAttribute("points", "0,0 100,0 50,50");
    figSvg.appendChild(sil);

    host.appendChild(figSvg);
    nodeEl.appendChild(host);
    world.appendChild(nodeEl);
    document.body.appendChild(world);

    try {
      const svg = composeDiagramSvg(world, d, { background: "transparent" });
      const nested = svg.querySelector("svg");
      expect(nested).not.toBeNull();
      const expectedBox = figureBox({ tile: { x: 0, y: 0 }, size: { w: 2, h: 2 } }, { scale: 0.75, dx: 0, dy: 0 });
      expect(Number(nested!.getAttribute("x"))).toBe(expectedBox.left);
      expect(Number(nested!.getAttribute("y"))).toBe(expectedBox.top);
      expect(Number(nested!.getAttribute("width"))).toBe(expectedBox.width);
      expect(Number(nested!.getAttribute("height"))).toBe(expectedBox.height);
      expect(nested!.getAttribute("viewBox")).toBe("0 0 400 320");

      const clonedPath = nested!.querySelector("path")!;
      expect(clonedPath.getAttribute("stroke")).toBe("rgb(35, 35, 39)");
      expect(clonedPath.getAttribute("fill")).toBe("none");
      expect(clonedPath.getAttribute("stroke-width")).toBe("0.9px");
      expect(clonedPath.getAttribute("stroke-dasharray")).toBe("1 3");
      expect(clonedPath.getAttribute("stroke-linejoin")).toBe("round");
      expect(clonedPath.getAttribute("stroke-linecap")).toBe("round");
      expect(clonedPath.getAttribute("vector-effect")).toBe("non-scaling-stroke");
      expect(clonedPath.getAttribute("opacity")).toBe("0.85");
      expect(clonedPath.getAttribute("style") ?? "").not.toContain("var(");

      const clonedSil = nested!.querySelector("polygon")!;
      expect(clonedSil.getAttribute("stroke")).toBe("rgb(164, 164, 172)");
      expect(clonedSil.getAttribute("fill")).toBe("rgb(255, 255, 255)");

      const clonedMaskRect = nested!.querySelector("mask rect")!;
      expect(clonedMaskRect.getAttribute("fill")).toBe("url(#hl-fd1g)");

      const labelText = [...svg.querySelectorAll("text")].find((t) => t.textContent === "Router");
      expect(labelText).toBeDefined();
      const anchor = labelAnchor({ tile: { x: 0, y: 0 }, size: { w: 2, h: 2 } });
      expect(Number(labelText!.getAttribute("x"))).toBe(anchor.sx);
      expect(Number(labelText!.getAttribute("y"))).toBeGreaterThan(anchor.sy);

      expect(svg.querySelectorAll("[class]")).toHaveLength(0);
    } finally {
      world.remove();
    }
  });

  it("emits <image href> for static user icons and refuses non-svg-data-url icons", () => {
    const safeIcon: UserIcon = {
      id: "u1",
      name: "Hex",
      svgDataUrl: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxjaXJjbGUvPjwvc3ZnPg==",
      footprint: { w: 2, h: 2 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    };
    const unsafeIcon: UserIcon = {
      id: "bad",
      name: "Evil",
      svgDataUrl: "https://example.com/evil.svg",
      footprint: { w: 2, h: 2 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    };
    const ctx = { footprintOf: () => ({ w: 2, h: 2 }) };
    let d: Diagram = { ...createDiagram("Static icons"), userIcons: [safeIcon, unsafeIcon] };
    d = addNode(d, ctx, { iconId: "user/u1", tile: { x: 0, y: 0 } })!.diagram;
    d = addNode(d, ctx, { iconId: "user/bad", tile: { x: 4, y: 0 } })!.diagram;

    const svg = composeDiagramSvg(document.createElement("div"), d, { background: "transparent" });
    const images = [...svg.querySelectorAll("image")];
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute("href")).toBe(safeIcon.svgDataUrl);
    expect(images[0]?.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
    expect(svg.querySelectorAll("[class]")).toHaveLength(0);
  });

  it("strips flow classes and edit-only connector overlays, respects solid vs dashed style, and excludes selection blue on selected zones", () => {
    const ctx = { footprintOf: () => ({ w: 2, h: 2 }) };
    let d = createDiagram("Connectors and zones");
    const a = addNode(d, ctx, { iconId: "test/router", tile: { x: 0, y: 0 } })!;
    d = a.diagram;
    const b = addNode(d, ctx, { iconId: "test/router", tile: { x: 4, y: 0 } })!;
    d = b.diagram;
    const c = addConnector(d, a.id, b.id)!;
    d = {
      ...c.diagram,
      connectors: c.diagram.connectors.map((item) => ({
        ...item,
        style: "solid",
        flow: "forward",
        label: "TLS",
      })),
    };
    const z = addZone(d, { x: -1, y: -1 }, { x: 7, y: 3 });
    d = z.diagram;

    const world = document.createElement("div");
    // Selected zone in DOM with accent stroke; export must still use muted zone outline.
    const zEl = document.createElement("div");
    zEl.className = "zone";
    zEl.dataset.zoneId = z.id;
    zEl.dataset.selected = "true";
    const zPoly = document.createElementNS(SVG_NS, "polygon");
    zPoly.setAttribute("class", "zone__shape");
    zPoly.setAttribute("style", "stroke: #2c86b8;");
    zEl.appendChild(zPoly);
    world.appendChild(zEl);

    // Connector in view mode with flow-forward class + edit-only halo/hit.
    const cSvg = document.createElementNS(SVG_NS, "svg");
    cSvg.setAttribute("class", "connector-layer__svg");
    const halo = document.createElementNS(SVG_NS, "path");
    halo.setAttribute("class", "connector__halo");
    halo.setAttribute("d", "M 64 96 L 192 160");
    const vis = document.createElementNS(SVG_NS, "path");
    vis.setAttribute("class", "connector flow-forward");
    vis.setAttribute("data-connector-id", c.id);
    vis.setAttribute("d", "M 64 96 L 192 160");
    vis.setAttribute("marker-end", "url(#connector-arrow)");
    const hit = document.createElementNS(SVG_NS, "path");
    hit.setAttribute("class", "connector__hit");
    hit.setAttribute("d", "M 64 96 L 192 160");
    cSvg.append(halo, vis, hit);
    world.appendChild(cSvg);
    document.body.appendChild(world);

    try {
      const svg = composeDiagramSvg(world, d, { background: "ground" });
      expect(svg.querySelectorAll("[class]")).toHaveLength(0);

      // Should have defs marker, ground rect, zone polygon, connector path, label backing rect, text.
      expect(svg.querySelector("defs marker#connector-arrow")).not.toBeNull();
      const exportedPoly = svg.querySelector("polygon")!;
      expect(exportedPoly.getAttribute("stroke")).not.toBe("#2c86b8");
      expect(exportedPoly.getAttribute("stroke")).not.toBe("rgb(44, 134, 184)");

      const paths = [...svg.querySelectorAll("path")].filter((p) => !p.closest("defs"));
      expect(paths).toHaveLength(1);
      expect(paths[0]?.getAttribute("marker-end")).toBe("url(#connector-arrow)");
      expect(paths[0]?.hasAttribute("stroke-dasharray")).toBe(false);

      const texts = [...svg.querySelectorAll("text")].map((t) => t.textContent);
      expect(texts).toContain("TLS");
    } finally {
      world.remove();
    }
  });
});
