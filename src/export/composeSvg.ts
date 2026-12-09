import { zoneFootprint } from "../canvas/canvasItems";
import { connectorRoute } from "../canvas/connectorTool";
import { figureBox, hitDiamond, labelAnchor } from "../canvas/nodePlacement";
import { nodeFootprint } from "../core/commands";
import { compareDepth, worldToScreen, type Footprint } from "../core/geometry";
import type { Calibration, Connector, Diagram, DiagramNode, TextLabel, Zone } from "../core/model";
import { routeMidpoint, routeToPathD } from "../core/routing";
import { diagramCommandCtx, findEmbeddedUserIcon, resolveDiagramIcon } from "../icons/myIcons";
import type { IconDefinition } from "../icons/types";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULT_PADDING = 32;
const PLACEHOLDER_CALIBRATION: Calibration = { scale: 0.75, dx: 0, dy: 0 };
const TEXT_FONT_SIZES: Record<TextLabel["size"], number> = { s: 13, m: 16, l: 22 };
const SVG_DATA_URL_RE = /^data:image\/svg\+xml(?=[;,])/i;

const INLINED_STYLE_PROPS = [
  "stroke",
  "fill",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linejoin",
  "stroke-linecap",
  "vector-effect",
  "opacity",
] as const;

const DEFS_TAGS = new Set([
  "defs",
  "mask",
  "lineargradient",
  "radialgradient",
  "clippath",
  "pattern",
  "filter",
  "marker",
  "stop",
]);

const INITIAL_SVG_VALUES: Record<string, Set<string>> = {
  stroke: new Set(["none"]),
  fill: new Set(["rgb(0, 0, 0)", "#000000", "#000"]),
  "stroke-width": new Set(["1px", "1"]),
  "stroke-dasharray": new Set(["none"]),
  "stroke-linejoin": new Set(["miter"]),
  "stroke-linecap": new Set(["butt"]),
  "vector-effect": new Set(["none"]),
  opacity: new Set(["1"]),
};

const CONCRETE_COLOR_RE = /^(#|rgb\(|rgba\(|hsl\(|hsla\(|hwb\(|lab\(|lch\(|oklab\(|oklch\(|color\()/i;

export type ExportBackground = "transparent" | "ground";

export type ComposeSvgOptions = {
  selectionIds?: string[];
  padding?: number;
  background: ExportBackground;
};

type RectBounds = { minX: number; minY: number; maxX: number; maxY: number };

type Palette = {
  ground: string;
  ink: string;
  muted: string;
  connectorStroke: string;
  connectorWidth: string;
  zoneOutline: string;
  zoneFillNeutral: string;
  zoneFillAccent: string;
  nodeLabel: string;
  fontCanvas: string;
};

const presentationStyleSupport = new WeakMap<Document, boolean>();

function supportsSvgPresentationStyles(doc: Document): boolean {
  const cached = presentationStyleSupport.get(doc);
  if (cached !== undefined) return cached;
  const win = doc.defaultView;
  if (!win || !doc.body) return false;
  const probeSvg = doc.createElementNS(SVG_NS, "svg");
  probeSvg.setAttribute(
    "style",
    "position:absolute;width:0;height:0;visibility:hidden;pointer-events:none",
  );
  const rect = doc.createElementNS(SVG_NS, "rect");
  rect.setAttribute("fill", "rgb(1, 2, 3)");
  probeSvg.appendChild(rect);
  doc.body.appendChild(probeSvg);
  const supported = win.getComputedStyle(rect).getPropertyValue("fill").trim() === "rgb(1, 2, 3)";
  probeSvg.remove();
  presentationStyleSupport.set(doc, supported);
  return supported;
}

function isConcreteColor(value: string): boolean {
  const v = value.trim();
  return v.length > 0 && !v.includes("var(") && !v.includes("color-mix(") && CONCRETE_COLOR_RE.test(v);
}

function resolveTheme(doc: Document, d: Diagram, win: Window | null): "light" | "dark" {
  const attr = doc.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  if (d.settings.theme === "light" || d.settings.theme === "dark") return d.settings.theme;
  return win?.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

function readTokenColor(rootStyle: CSSStyleDeclaration | null, token: string, fallback: string): string {
  const raw = rootStyle?.getPropertyValue(token).trim() ?? "";
  return isConcreteColor(raw) ? raw : fallback;
}

const FONT_CANVAS_FALLBACK = '"IBM Plex Sans Condensed", "IBM Plex Sans", system-ui, sans-serif';

const THEME_DEFAULTS: Record<"light" | "dark", Palette> = {
  light: {
    ground: "#ffffff",
    ink: "#232327",
    muted: "#6f6f78",
    connectorStroke: "#232327",
    connectorWidth: "1.5px",
    zoneOutline: "#6f6f78",
    zoneFillNeutral: "rgba(35, 35, 39, 0.04)",
    zoneFillAccent: "rgba(44, 134, 184, 0.07)",
    nodeLabel: "#232327",
    fontCanvas: FONT_CANVAS_FALLBACK,
  },
  dark: {
    ground: "#08090a",
    ink: "#d0d6e0",
    muted: "#8a8c95",
    connectorStroke: "#d0d6e0",
    connectorWidth: "1.5px",
    zoneOutline: "#8a8c95",
    zoneFillNeutral: "rgba(208, 214, 224, 0.04)",
    zoneFillAccent: "rgba(108, 195, 234, 0.07)",
    nodeLabel: "#d0d6e0",
    fontCanvas: FONT_CANVAS_FALLBACK,
  },
};

function resolvePalette(world: HTMLElement, d: Diagram): Palette {
  const doc = world.ownerDocument;
  const win = doc.defaultView;
  const theme = resolveTheme(doc, d, win);
  const defaults = THEME_DEFAULTS[theme];

  const rootStyle = win ? win.getComputedStyle(doc.documentElement) : null;
  const bodyBg = win && doc.body ? win.getComputedStyle(doc.body).backgroundColor.trim() : "";
  const groundFallback =
    isConcreteColor(bodyBg) && bodyBg !== "rgba(0, 0, 0, 0)" && bodyBg !== "transparent"
      ? bodyBg
      : defaults.ground;

  const fontRaw = rootStyle?.getPropertyValue("--font-canvas").trim() ?? "";
  const widthRaw = rootStyle?.getPropertyValue("--connector-width").trim() ?? "";

  return {
    ground: readTokenColor(rootStyle, "--ground", groundFallback),
    ink: readTokenColor(rootStyle, "--ink", defaults.ink),
    muted: readTokenColor(rootStyle, "--muted", defaults.muted),
    connectorStroke: readTokenColor(rootStyle, "--connector-stroke", readTokenColor(rootStyle, "--ink", defaults.connectorStroke)),
    connectorWidth: widthRaw && !widthRaw.includes("var(") ? widthRaw : defaults.connectorWidth,
    zoneOutline: readTokenColor(rootStyle, "--zone-outline", readTokenColor(rootStyle, "--muted", defaults.zoneOutline)),
    zoneFillNeutral: readTokenColor(rootStyle, "--zone-fill-neutral", defaults.zoneFillNeutral),
    zoneFillAccent: readTokenColor(rootStyle, "--zone-fill-accent", defaults.zoneFillAccent),
    nodeLabel: readTokenColor(rootStyle, "--node-label", readTokenColor(rootStyle, "--ink", defaults.nodeLabel)),
    fontCanvas: fontRaw && !fontRaw.includes("var(") ? fontRaw : defaults.fontCanvas,
  };
}

function resolveLabelStyle(
  win: Window | null,
  el: HTMLElement | null,
  fallbackFill: string,
  palette: Palette,
): { fill: string; fontFamily: string } {
  const style = el && win ? win.getComputedStyle(el) : null;
  const fill = isConcreteColor(style?.color ?? "") ? style!.color : fallbackFill;
  const fontFamily =
    style?.fontFamily && !style.fontFamily.includes("var(") ? style.fontFamily : palette.fontCanvas;
  return { fill, fontFamily };
}

function unionRect(acc: RectBounds | null, rect: { left: number; top: number; right: number; bottom: number }): RectBounds {
  if (!acc) {
    return { minX: rect.left, minY: rect.top, maxX: rect.right, maxY: rect.bottom };
  }
  return {
    minX: Math.min(acc.minX, rect.left),
    minY: Math.min(acc.minY, rect.top),
    maxX: Math.max(acc.maxX, rect.right),
    maxY: Math.max(acc.maxY, rect.bottom),
  };
}

function unionBox(acc: RectBounds | null, box: { left: number; top: number; width: number; height: number }): RectBounds {
  return unionRect(acc, {
    left: box.left,
    top: box.top,
    right: box.left + box.width,
    bottom: box.top + box.height,
  });
}

function measureLabelSize(el: HTMLElement | null, text: string, fontSize: number, maxChars: number, padX: number, padY: number, lineRatio: number): { w: number; h: number } {
  if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
    return { w: Math.max(el.offsetWidth, el.scrollWidth), h: el.offsetHeight };
  }
  const chars = Math.min(maxChars, text.length);
  return {
    w: Math.ceil(Math.max(fontSize, chars * fontSize * 0.55) + padX),
    h: Math.ceil(fontSize * lineRatio + padY),
  };
}

function normalizeLocalUrl(value: string): string {
  return value.replace(/url\((["']?)[^)#"']*#([^)"']+)\1\)/g, "url(#$2)");
}

function normalizeUrlAttributes(el: Element): void {
  for (const attr of ["fill", "stroke", "mask", "clip-path", "filter"]) {
    const val = el.getAttribute(attr);
    if (val && val.includes("url(")) {
      el.setAttribute(attr, normalizeLocalUrl(val));
    }
  }
}

function inlineSvgSubtree(
  origParent: Element,
  cloneParent: Element,
  win: Window | null,
  mapAttrs: boolean,
  inDefs: boolean,
): void {
  const count = Math.min(origParent.children.length, cloneParent.children.length);
  for (let i = 0; i < count; i++) {
    const origEl = origParent.children[i]!;
    const cloneEl = cloneParent.children[i]!;
    cloneEl.removeAttribute("class");
    const isDefs = inDefs || DEFS_TAGS.has(origEl.localName.toLowerCase());

    if (isDefs) {
      normalizeUrlAttributes(cloneEl);
    } else if (win) {
      const cs = win.getComputedStyle(origEl);
      const inlineStyle = (origEl as SVGElement).style;
      for (const prop of INLINED_STYLE_PROPS) {
        let val = normalizeLocalUrl(cs.getPropertyValue(prop).trim());
        const attr = origEl.getAttribute(prop);
        if (
          !mapAttrs &&
          attr !== null &&
          (!inlineStyle || inlineStyle.getPropertyValue(prop) === "") &&
          INITIAL_SVG_VALUES[prop]?.has(val)
        ) {
          val = normalizeLocalUrl(attr);
        } else if (!val || val.includes("var(")) {
          val = attr !== null ? normalizeLocalUrl(attr) : "";
        }
        if (val) {
          cloneEl.setAttribute(prop, val);
        }
      }
      normalizeUrlAttributes(cloneEl);
      if ("style" in cloneEl && (cloneEl as SVGElement).style) {
        const clonedStyle = (cloneEl as SVGElement).style;
        for (const prop of INLINED_STYLE_PROPS) {
          clonedStyle.removeProperty(prop);
        }
        clonedStyle.removeProperty("transition");
        if (cloneEl.getAttribute("style")?.trim() === "") {
          cloneEl.removeAttribute("style");
        }
      }
    }

    inlineSvgSubtree(origEl, cloneEl, win, mapAttrs, isDefs);
  }
}

function safeFindByAttr(root: Element, attr: string, id: string): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>(`[${attr}]`)) {
    if (el.getAttribute(attr) === id) return el;
  }
  return null;
}

function safeFindPathByAttr(root: Element, attr: string, id: string): SVGPathElement | null {
  for (const el of root.querySelectorAll<SVGPathElement>(`path[${attr}]`)) {
    if (el.getAttribute(attr) === id) return el;
  }
  return null;
}

function createTextElement(
  doc: Document,
  opts: {
    x: number;
    y: number;
    text: string;
    fill: string;
    fontFamily: string;
    fontSize: number;
    fontWeight: string;
    textAnchor: "start" | "middle";
  },
): SVGTextElement {
  const el = doc.createElementNS(SVG_NS, "text");
  el.setAttribute("x", String(opts.x));
  el.setAttribute("y", String(opts.y));
  el.setAttribute("text-anchor", opts.textAnchor);
  el.setAttribute("dominant-baseline", "central");
  el.setAttribute("fill", opts.fill);
  el.setAttribute("font-family", opts.fontFamily);
  el.setAttribute("font-size", String(opts.fontSize));
  el.setAttribute("font-weight", opts.fontWeight);
  el.textContent = opts.text;
  return el;
}

function buildZoneElements(
  doc: Document,
  world: HTMLElement,
  zone: Zone,
  palette: Palette,
): { nodes: SVGElement[]; bounds: RectBounds } {
  const fp = zoneFootprint({ from: zone.from, to: zone.to });
  const diamond = hitDiamond(fp);
  let bounds = unionBox(null, diamond);

  const zoneEl = safeFindByAttr(world, "data-zone-id", zone.id);
  const livePoly = zoneEl?.querySelector<SVGPolygonElement>("polygon") ?? null;
  const win = doc.defaultView;
  const isSelected = zoneEl?.dataset.selected === "true";

  const poly = livePoly
    ? (doc.importNode(livePoly, true) as SVGPolygonElement)
    : doc.createElementNS(SVG_NS, "polygon");
  poly.removeAttribute("class");
  poly.removeAttribute("style");
  poly.setAttribute("points", diamond.points);

  const liveStyle = livePoly && win ? win.getComputedStyle(livePoly) : null;
  const liveFill = liveStyle?.fill.trim() ?? "";
  const fallbackFill = zone.tone === "accent" ? palette.zoneFillAccent : palette.zoneFillNeutral;
  const fill = isConcreteColor(liveFill) ? liveFill : fallbackFill;

  const liveStroke = !isSelected && liveStyle ? liveStyle.stroke.trim() : "";
  const stroke = isConcreteColor(liveStroke) ? liveStroke : palette.zoneOutline;

  const liveWidth = liveStyle?.strokeWidth.trim() ?? "";
  const strokeWidth = liveWidth && !liveWidth.includes("var(") ? liveWidth : "1px";

  const liveDash = liveStyle?.strokeDasharray.trim() ?? "";
  const strokeDasharray = liveDash && liveDash !== "none" && !liveDash.includes("var(") ? liveDash : "4 4";

  const liveOpacity = liveStyle?.opacity.trim() ?? "";

  poly.setAttribute("fill", fill);
  poly.setAttribute("stroke", stroke);
  poly.setAttribute("stroke-width", strokeWidth);
  poly.setAttribute("stroke-dasharray", strokeDasharray);
  poly.setAttribute("stroke-linejoin", "round");
  poly.setAttribute("vector-effect", "non-scaling-stroke");
  if (liveOpacity && liveOpacity !== "1") {
    poly.setAttribute("opacity", liveOpacity);
  }

  const group = doc.createElementNS(SVG_NS, "g");
  group.setAttribute("transform", `translate(${diamond.left} ${diamond.top})`);
  group.appendChild(poly);

  const out: SVGElement[] = [group];
  if (zone.label) {
    const top = worldToScreen(zone.from);
    const left = worldToScreen({ x: zone.from.x, y: zone.to.y });
    const labelPos = { sx: (top.sx + left.sx) / 2, sy: (top.sy + left.sy) / 2 };
    const labelEl = zoneEl?.querySelector<HTMLElement>(".zone__label") ?? null;
    const labelSize = measureLabelSize(labelEl, zone.label, 13, 24, 0, 0, 1.45);
    bounds = unionRect(bounds, {
      left: labelPos.sx + 6,
      top: labelPos.sy - labelSize.h / 2,
      right: labelPos.sx + 6 + labelSize.w,
      bottom: labelPos.sy + labelSize.h / 2,
    });
    const { fill: labelColor, fontFamily } = resolveLabelStyle(win, labelEl, palette.muted, palette);
    out.push(
      createTextElement(doc, {
        x: labelPos.sx + 6,
        y: labelPos.sy,
        text: zone.label,
        fill: labelColor,
        fontFamily,
        fontSize: 13,
        fontWeight: "500",
        textAnchor: "start",
      }),
    );
  }

  return { nodes: out, bounds };
}

function buildConnectorElements(
  doc: Document,
  world: HTMLElement,
  d: Diagram,
  connector: Connector,
  palette: Palette,
): { nodes: SVGElement[]; bounds: RectBounds } | null {
  const route = connectorRoute(d, connector);
  if (!route || route.length === 0) return null;

  let bounds: RectBounds | null = null;
  for (const pt of route) {
    const s = worldToScreen(pt);
    bounds = unionRect(bounds, {
      left: s.sx - 6,
      top: s.sy - 6,
      right: s.sx + 6,
      bottom: s.sy + 6,
    });
  }

  const win = doc.defaultView;
  const livePath = safeFindPathByAttr(world, "data-connector-id", connector.id);
  const path = livePath
    ? (doc.importNode(livePath, true) as SVGPathElement)
    : doc.createElementNS(SVG_NS, "path");
  path.removeAttribute("class");
  path.removeAttribute("style");
  path.setAttribute("d", routeToPathD(route));

  if (connector.flow === "backward") {
    path.setAttribute("marker-start", "url(#connector-arrow)");
    path.removeAttribute("marker-end");
  } else {
    path.setAttribute("marker-end", "url(#connector-arrow)");
    path.removeAttribute("marker-start");
  }

  const liveStyle = livePath && win ? win.getComputedStyle(livePath) : null;
  const liveStroke = liveStyle?.stroke.trim() ?? "";
  const stroke = isConcreteColor(liveStroke) ? liveStroke : palette.connectorStroke;
  const liveWidth = liveStyle?.strokeWidth.trim() ?? "";
  const strokeWidth = liveWidth && !liveWidth.includes("var(") ? liveWidth : palette.connectorWidth;
  const liveOpacity = liveStyle?.opacity.trim() ?? "";

  path.setAttribute("fill", "none");
  path.setAttribute("stroke", stroke);
  path.setAttribute("stroke-width", strokeWidth);
  path.setAttribute("stroke-linejoin", "round");
  if (connector.style === "dashed") {
    path.setAttribute("stroke-dasharray", "6 5");
  } else {
    path.removeAttribute("stroke-dasharray");
  }
  if (liveOpacity && liveOpacity !== "1") {
    path.setAttribute("opacity", liveOpacity);
  }

  const out: SVGElement[] = [path];

  if (connector.label) {
    const mid = worldToScreen(routeMidpoint(route));
    const labelContainer = livePath
      ? world.querySelectorAll<HTMLElement>(".connector__label")
      : [];
    let matchedLabelEl: HTMLElement | null = null;
    for (const el of labelContainer) {
      if (el.textContent === connector.label) {
        matchedLabelEl = el;
        break;
      }
    }
    const labelSize = measureLabelSize(matchedLabelEl, connector.label, 13, 24, 8, 0, 1.45);
    const labelRect = {
      left: mid.sx - labelSize.w / 2,
      top: mid.sy - labelSize.h / 2,
      right: mid.sx + labelSize.w / 2,
      bottom: mid.sy + labelSize.h / 2,
    };
    bounds = unionRect(bounds, labelRect);

    const backing = doc.createElementNS(SVG_NS, "rect");
    backing.setAttribute("x", String(labelRect.left));
    backing.setAttribute("y", String(labelRect.top));
    backing.setAttribute("width", String(labelSize.w));
    backing.setAttribute("height", String(labelSize.h));
    backing.setAttribute("fill", palette.ground);
    out.push(backing);

    const { fill: labelColor, fontFamily } = resolveLabelStyle(win, matchedLabelEl, palette.nodeLabel, palette);
    out.push(
      createTextElement(doc, {
        x: mid.sx,
        y: mid.sy,
        text: connector.label,
        fill: labelColor,
        fontFamily,
        fontSize: 13,
        fontWeight: "500",
        textAnchor: "middle",
      }),
    );
  }

  return { nodes: out, bounds: bounds! };
}

function buildPlaceholderElements(
  doc: Document,
  box: { left: number; top: number; width: number; height: number },
  iconId: string,
  palette: Palette,
): SVGElement[] {
  const rect = doc.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", String(box.left));
  rect.setAttribute("y", String(box.top));
  rect.setAttribute("width", String(box.width));
  rect.setAttribute("height", String(box.height));
  rect.setAttribute("fill", "none");
  rect.setAttribute("stroke", palette.muted);
  rect.setAttribute("stroke-width", "1");
  rect.setAttribute("stroke-dasharray", "4 4");

  const label = createTextElement(doc, {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    text: iconId,
    fill: palette.muted,
    fontFamily: palette.fontCanvas,
    fontSize: 13,
    fontWeight: "400",
    textAnchor: "middle",
  });
  return [rect, label];
}

function buildNodeElements(
  doc: Document,
  world: HTMLElement,
  d: Diagram,
  entry: { node: DiagramNode; footprint: Footprint; icon: IconDefinition | undefined },
  palette: Palette,
  mapAttrs: boolean,
): { nodes: SVGElement[]; bounds: RectBounds } {
  const { node, footprint, icon } = entry;
  const box = figureBox(footprint, icon?.calibration ?? PLACEHOLDER_CALIBRATION);
  const diamond = hitDiamond(footprint);
  let bounds = unionBox(null, box);
  bounds = unionBox(bounds, diamond);

  const win = doc.defaultView;
  const nodeEl = safeFindByAttr(world, "data-node-id", node.id);
  const out: SVGElement[] = [];

  if (icon?.kind === "static") {
    const embedded = findEmbeddedUserIcon(d, node.iconId);
    const liveImg = nodeEl?.querySelector<HTMLImageElement>("[data-figure-host] img") ?? null;
    const svgDataUrl = embedded?.svgDataUrl ?? liveImg?.getAttribute("src") ?? "";
    if (SVG_DATA_URL_RE.test(svgDataUrl.trim())) {
      const image = doc.createElementNS(SVG_NS, "image");
      image.setAttribute("href", svgDataUrl);
      image.setAttribute("x", String(box.left));
      image.setAttribute("y", String(box.top));
      image.setAttribute("width", String(box.width));
      image.setAttribute("height", String(box.height));
      image.setAttribute("preserveAspectRatio", "xMidYMid meet");
      out.push(image);
    } else {
      out.push(...buildPlaceholderElements(doc, box, node.iconId, palette));
    }
  } else {
    const liveSvg =
      nodeEl?.querySelector<SVGSVGElement>("[data-figure-host] svg") ??
      nodeEl?.querySelector<SVGSVGElement>("svg:not([data-hit])") ??
      null;
    if (liveSvg) {
      const nested = doc.importNode(liveSvg, true) as SVGSVGElement;
      nested.removeAttribute("class");
      nested.removeAttribute("style");
      nested.removeAttribute("tabindex");
      nested.removeAttribute("aria-hidden");
      nested.setAttribute("x", String(box.left));
      nested.setAttribute("y", String(box.top));
      nested.setAttribute("width", String(box.width));
      nested.setAttribute("height", String(box.height));
      if (!nested.getAttribute("viewBox")) {
        nested.setAttribute("viewBox", "0 0 400 320");
      }
      inlineSvgSubtree(liveSvg, nested, win, mapAttrs, false);
      out.push(nested);
    } else {
      out.push(...buildPlaceholderElements(doc, box, node.iconId, palette));
    }
  }

  if (node.label) {
    const anchor = labelAnchor(footprint);
    const labelEl = nodeEl?.querySelector<HTMLElement>(".node__label") ?? null;
    const labelSize = measureLabelSize(labelEl, node.label, 13, 24, 0, 0, 1.45);
    const labelTop = anchor.sy + 4;
    bounds = unionRect(bounds, {
      left: anchor.sx - labelSize.w / 2,
      top: labelTop,
      right: anchor.sx + labelSize.w / 2,
      bottom: labelTop + labelSize.h,
    });
    const { fill: labelColor, fontFamily } = resolveLabelStyle(win, labelEl, palette.nodeLabel, palette);
    out.push(
      createTextElement(doc, {
        x: anchor.sx,
        y: labelTop + labelSize.h / 2,
        text: node.label,
        fill: labelColor,
        fontFamily,
        fontSize: 13,
        fontWeight: "500",
        textAnchor: "middle",
      }),
    );
  }

  return { nodes: out, bounds };
}

function buildTextElements(
  doc: Document,
  world: HTMLElement,
  textItem: TextLabel,
  palette: Palette,
): { nodes: SVGElement[]; bounds: RectBounds } {
  const at = worldToScreen({ x: textItem.tile.x + 0.5, y: textItem.tile.y + 0.5 });
  const fontSize = TEXT_FONT_SIZES[textItem.size];
  const textEl = safeFindByAttr(world, "data-text-id", textItem.id);
  const size = measureLabelSize(textEl, textItem.text, fontSize, 200, 8, 4, 1.2);
  const bounds: RectBounds = {
    minX: at.sx - size.w / 2,
    minY: at.sy - size.h / 2,
    maxX: at.sx + size.w / 2,
    maxY: at.sy + size.h / 2,
  };

  const win = doc.defaultView;
  const { fill, fontFamily } = resolveLabelStyle(win, textEl, palette.ink, palette);

  const el = createTextElement(doc, {
    x: at.sx,
    y: at.sy,
    text: textItem.text,
    fill,
    fontFamily,
    fontSize,
    fontWeight: "500",
    textAnchor: "middle",
  });

  return { nodes: [el], bounds };
}

function mergeBounds(acc: RectBounds | null, next: RectBounds): RectBounds {
  return acc
    ? {
        minX: Math.min(acc.minX, next.minX),
        minY: Math.min(acc.minY, next.minY),
        maxX: Math.max(acc.maxX, next.maxX),
        maxY: Math.max(acc.maxY, next.maxY),
      }
    : next;
}

/**
 * Composes a self-contained static `<svg>` of the diagram (or selected subset) from the live canvas DOM and model.
 * Excludes the grid and edit-only construction overlays, inlines computed styles, and strips all `class` attributes.
 */
export function composeDiagramSvg(
  world: HTMLElement,
  d: Diagram,
  opts: ComposeSvgOptions,
): SVGSVGElement {
  const doc = world.ownerDocument;
  const padding = opts.padding ?? DEFAULT_PADDING;
  const selected = opts.selectionIds ? new Set(opts.selectionIds) : null;
  const include = (id: string) => selected === null || selected.has(id);
  const palette = resolvePalette(world, d);
  const mapAttrs = supportsSvgPresentationStyles(doc);

  let bounds: RectBounds | null = null;

  const zoneNodes: SVGElement[] = [];
  for (const zone of d.zones) {
    if (!include(zone.id)) continue;
    const built = buildZoneElements(doc, world, zone, palette);
    zoneNodes.push(...built.nodes);
    bounds = mergeBounds(bounds, built.bounds);
  }

  const connectorNodes: SVGElement[] = [];
  let hasConnectors = false;
  for (const connector of d.connectors) {
    if (!include(connector.id)) continue;
    const built = buildConnectorElements(doc, world, d, connector, palette);
    if (!built) continue;
    hasConnectors = true;
    connectorNodes.push(...built.nodes);
    bounds = mergeBounds(bounds, built.bounds);
  }

  const ctx = diagramCommandCtx(d);
  const orderedNodes = d.nodes
    .filter((n) => include(n.id))
    .map((node) => ({
      node,
      footprint: nodeFootprint(node, ctx),
      icon: resolveDiagramIcon(d, node.iconId),
    }))
    .sort((a, b) => compareDepth(a.footprint, b.footprint));

  const nodeEls: SVGElement[] = [];
  for (const entry of orderedNodes) {
    const built = buildNodeElements(doc, world, d, entry, palette, mapAttrs);
    nodeEls.push(...built.nodes);
    bounds = mergeBounds(bounds, built.bounds);
  }

  const textEls: SVGElement[] = [];
  for (const textItem of d.texts) {
    if (!include(textItem.id)) continue;
    const built = buildTextElements(doc, world, textItem, palette);
    textEls.push(...built.nodes);
    bounds = mergeBounds(bounds, built.bounds);
  }

  const minX = bounds ? Math.floor(bounds.minX) - padding : -padding;
  const minY = bounds ? Math.floor(bounds.minY) - padding : -padding;
  const maxX = bounds ? Math.ceil(bounds.maxX) + padding : padding;
  const maxY = bounds ? Math.ceil(bounds.maxY) + padding : padding;
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);

  const root = doc.createElementNS(SVG_NS, "svg");
  root.setAttribute("xmlns", SVG_NS);
  root.setAttribute("viewBox", `${minX} ${minY} ${width} ${height}`);
  root.setAttribute("width", String(width));
  root.setAttribute("height", String(height));

  if (hasConnectors) {
    const defs = doc.createElementNS(SVG_NS, "defs");
    const marker = doc.createElementNS(SVG_NS, "marker");
    marker.setAttribute("id", "connector-arrow");
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "10");
    marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "6");
    marker.setAttribute("markerHeight", "6");
    marker.setAttribute("orient", "auto-start-reverse");
    const arrowPath = doc.createElementNS(SVG_NS, "path");
    arrowPath.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
    arrowPath.setAttribute("fill", palette.connectorStroke);
    arrowPath.setAttribute("stroke", "none");
    marker.appendChild(arrowPath);
    defs.appendChild(marker);
    root.appendChild(defs);
  }

  if (opts.background === "ground") {
    const bg = doc.createElementNS(SVG_NS, "rect");
    bg.setAttribute("x", String(minX));
    bg.setAttribute("y", String(minY));
    bg.setAttribute("width", String(width));
    bg.setAttribute("height", String(height));
    bg.setAttribute("fill", palette.ground);
    root.appendChild(bg);
  }

  root.append(...zoneNodes, ...connectorNodes, ...nodeEls, ...textEls);

  for (const el of root.querySelectorAll("[class]")) {
    el.removeAttribute("class");
  }

  return root;
}
