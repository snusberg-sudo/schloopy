/**
 * Performance spike: 200 live Hairline figures in one CSS-transformed viewport.
 *
 * Open /spike/perf.html on the dev server. Plain drag pans, Alt+drag moves the
 * figure under the pointer, the wheel zooms around the pointer.
 *
 * Fallback toggles (query params), in the spec's order:
 *   pause=1          figures pause during an active pan, zoom or drag
 *   unmount=1        figures outside the viewport (plus one viewport of margin) are unmounted
 *   snapshot=<zoom>  below that zoom, figures are swapped for an <img> of their rest pose
 *
 * Not a fallback, a compositing hint (will-change: transform) to measure alongside them:
 *   layers=world     the transformed world container gets its own layer
 *   layers=hosts     every figure host gets its own layer
 *   layers=both      both
 *
 * The measuring script (spike/measure.ts) drives the page through window.__perf.
 */
import "@fontsource/ibm-plex-sans/400.css";
import "../src/styles/tokens.css";
import { compareDepth, worldToScreen } from "../src/core/geometry";
import type { DiagramNode } from "../src/core/model";
import { loadDiagram } from "../src/core/schema";
import { PACKAGE_ICONS } from "../src/icons/packageManifest";
import type { IconDefinition, IconHandle } from "../src/icons/types";

// ---------------------------------------------------------------------------
// Frame gate. Hairline runs every figure on one shared loop that calls the
// global requestAnimationFrame each frame. The page's own loops use the native
// function, so every call through the global one is figure work: we count it,
// and while the gate is closed (pause fallback) we hold it until release.

const nativeRaf = window.requestAnimationFrame.bind(window);
const nativeCancel = window.cancelAnimationFrame.bind(window);
const held = new Map<number, FrameRequestCallback>();
let heldId = 0x40000000;
let gateClosed = false;
let figureCallbacks = 0;

const counted =
  (cb: FrameRequestCallback): FrameRequestCallback =>
  (t) => {
    figureCallbacks++;
    cb(t);
  };

window.requestAnimationFrame = (cb) => {
  if (!gateClosed) return nativeRaf(counted(cb));
  heldId++;
  held.set(heldId, cb);
  return heldId;
};
window.cancelAnimationFrame = (id) => {
  if (!held.delete(id)) nativeCancel(id);
};

function setGate(closed: boolean): void {
  if (closed === gateClosed) return;
  gateClosed = closed;
  if (closed) return;
  const callbacks = [...held.values()];
  held.clear();
  for (const cb of callbacks) nativeRaf(counted(cb));
}

// ---------------------------------------------------------------------------
// Options

const params = new URLSearchParams(location.search);
const snapshotParam = params.get("snapshot");
const FALLBACKS = {
  pause: params.get("pause") === "1",
  unmount: params.get("unmount") === "1",
  snapshotBelowZoom: snapshotParam === null ? null : Number(snapshotParam),
};
const LAYERS = params.get("layers") ?? "none";
const LAYER_WORLD = LAYERS === "world" || LAYERS === "both";
const LAYER_HOSTS = LAYERS === "hosts" || LAYERS === "both";
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;
const WHEEL_ZOOM_RATE = 0.002;
const WHEEL_IDLE_MS = 150;
const FRAME_W = 400;
const FRAME_H = 320;

// ---------------------------------------------------------------------------
// Figures

type Box = { x: number; y: number; w: number; h: number };
type Figure = {
  node: DiagramNode;
  icon: IconDefinition;
  host: HTMLDivElement;
  box: Box;
  state: "none" | "live" | "snapshot";
  handle?: IconHandle;
};

const viewportEl = document.getElementById("viewport") as HTMLDivElement;
const worldEl = document.getElementById("world") as HTMLDivElement;
const meterEl = document.getElementById("meter") as HTMLDivElement;
const iconsById = new Map(PACKAGE_ICONS.map((icon) => [icon.id, icon]));
const snapshots = new Map<string, string>(); // icon id -> blob URL of the rest-pose SVG
const figures: Figure[] = [];

/** Bottom-centre of the figure frame sits on the footprint's near corner. */
function figureBox(node: DiagramNode, icon: IconDefinition): Box {
  const near = worldToScreen({ x: node.tile.x + icon.footprint.w, y: node.tile.y + icon.footprint.h });
  const { scale, dx, dy } = icon.calibration;
  const w = FRAME_W * scale;
  const h = FRAME_H * scale;
  return { x: near.sx - w / 2 + dx, y: near.sy - h + dy, w, h };
}

function placeHost(f: Figure): void {
  f.host.style.transform = `translate(${f.box.x}px, ${f.box.y}px)`;
}

function mountLive(f: Figure): void {
  f.host.replaceChildren();
  f.handle = f.icon.mount(f.host, {
    intensity: f.node.intensity,
    play: f.node.play,
    theme: "light",
    label: f.node.label ?? f.icon.name,
    interactive: false,
  });
  f.state = "live";
}

function setState(f: Figure, next: Figure["state"]): void {
  if (f.state === next) return;
  f.handle?.destroy();
  f.handle = undefined;
  f.host.replaceChildren();
  f.state = "none";
  if (next === "live") mountLive(f);
  if (next === "snapshot") {
    const img = document.createElement("img");
    img.alt = "";
    img.src = snapshots.get(f.icon.id) ?? "";
    f.host.append(img);
    f.state = "snapshot";
  }
}

// ---------------------------------------------------------------------------
// Rest-pose snapshots: mount each icon once at rest, offscreen, and serialise
// its SVG with the computed paint inlined so it renders the same inside <img>.

const PAINT_PROPS = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-linejoin",
  "stroke-linecap",
  "opacity",
  "display",
  "visibility",
] as const;

async function nextFrame(): Promise<void> {
  await new Promise<void>((resolve) => nativeRaf(() => resolve()));
}

async function waitForSvg(host: HTMLElement): Promise<SVGSVGElement> {
  for (let i = 0; i < 600; i++) {
    const svg = host.querySelector("svg");
    if (svg) return svg;
    await nextFrame();
  }
  throw new Error("figure did not draw within 600 frames");
}

async function buildSnapshot(icon: IconDefinition): Promise<string> {
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${FRAME_W * icon.calibration.scale}px`;
  document.body.append(host);
  const handle = icon.mount(host, { intensity: 0.5, play: false, theme: "light", label: icon.name, interactive: false });
  const live = await waitForSvg(host);
  const copy = live.cloneNode(true) as SVGSVGElement;
  const liveEls = [live, ...live.querySelectorAll("*")];
  const copyEls = [copy, ...copy.querySelectorAll("*")];
  liveEls.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const target = copyEls[i] as SVGElement;
    target.removeAttribute("class");
    target.setAttribute("style", PAINT_PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";"));
  });
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(FRAME_W));
  copy.setAttribute("height", String(FRAME_H));
  handle.destroy();
  host.remove();
  const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" });
  return URL.createObjectURL(blob);
}

// ---------------------------------------------------------------------------
// View

const view = { panX: 0, panY: 0, zoom: 1 };
let reconcileQueued = false;

function applyView(): void {
  worldEl.style.transform = `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`;
  if (!reconcileQueued && (FALLBACKS.unmount || FALLBACKS.snapshotBelowZoom !== null)) {
    reconcileQueued = true;
    nativeRaf(reconcile);
  }
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Brings every figure to the state the fallbacks ask for at the current view. */
function reconcile(): void {
  reconcileQueued = false;
  const vw = viewportEl.clientWidth / view.zoom;
  const vh = viewportEl.clientHeight / view.zoom;
  const left = -view.panX / view.zoom;
  const top = -view.panY / view.zoom;
  const region: Box = { x: left - vw, y: top - vh, w: vw * 3, h: vh * 3 }; // one viewport of margin
  const snapshot = FALLBACKS.snapshotBelowZoom !== null && view.zoom < FALLBACKS.snapshotBelowZoom;
  for (const f of figures) {
    if (FALLBACKS.unmount && !intersects(f.box, region)) setState(f, "none");
    else setState(f, snapshot ? "snapshot" : "live");
  }
}

function contentBounds(): Box {
  const x0 = Math.min(...figures.map((f) => f.box.x));
  const y0 = Math.min(...figures.map((f) => f.box.y));
  const x1 = Math.max(...figures.map((f) => f.box.x + f.box.w));
  const y1 = Math.max(...figures.map((f) => f.box.y + f.box.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Centres the content at the given zoom. */
function centre(zoom: number): void {
  const b = contentBounds();
  view.zoom = zoom;
  view.panX = viewportEl.clientWidth / 2 - (b.x + b.w / 2) * zoom;
  view.panY = viewportEl.clientHeight / 2 - (b.y + b.h / 2) * zoom;
  applyView();
}

function fitZoom(): number {
  const b = contentBounds();
  return Math.min(viewportEl.clientWidth / b.w, viewportEl.clientHeight / b.h) * 0.95;
}

function toWorld(clientX: number, clientY: number): { x: number; y: number } {
  return { x: (clientX - view.panX) / view.zoom, y: (clientY - view.panY) / view.zoom };
}

// ---------------------------------------------------------------------------
// Interaction

let dragging: { pointerId: number; lastX: number; lastY: number; figure: Figure | null } | null = null;
let wheeling = false;
let wheelTimer = 0;

/** Time from an input event's timestamp to its handler: how long input waits on a busy main thread. */
let inputDelays: number[] | null = null;
function noteInput(e: Event): void {
  inputDelays?.push(performance.now() - e.timeStamp);
}

function interactionChanged(): void {
  if (FALLBACKS.pause) setGate(dragging !== null || wheeling);
}

function hitTest(clientX: number, clientY: number): Figure | null {
  const p = toWorld(clientX, clientY);
  for (let i = figures.length - 1; i >= 0; i--) {
    const b = figures[i].box;
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return figures[i];
  }
  return null;
}

viewportEl.addEventListener("pointerdown", (e) => {
  if (dragging) return;
  viewportEl.setPointerCapture(e.pointerId);
  dragging = {
    pointerId: e.pointerId,
    lastX: e.clientX,
    lastY: e.clientY,
    figure: e.altKey ? hitTest(e.clientX, e.clientY) : null,
  };
  interactionChanged();
});

viewportEl.addEventListener("pointermove", (e) => {
  if (!dragging || e.pointerId !== dragging.pointerId) return;
  noteInput(e);
  const dx = e.clientX - dragging.lastX;
  const dy = e.clientY - dragging.lastY;
  dragging.lastX = e.clientX;
  dragging.lastY = e.clientY;
  if (dragging.figure) {
    dragging.figure.box.x += dx / view.zoom;
    dragging.figure.box.y += dy / view.zoom;
    placeHost(dragging.figure);
  } else {
    view.panX += dx;
    view.panY += dy;
    applyView();
  }
});

function endDrag(e: PointerEvent): void {
  if (!dragging || e.pointerId !== dragging.pointerId) return;
  dragging = null;
  interactionChanged();
}
viewportEl.addEventListener("pointerup", endDrag);
viewportEl.addEventListener("pointercancel", endDrag);

viewportEl.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    noteInput(e);
    const before = toWorld(e.clientX, e.clientY);
    view.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * Math.exp(-e.deltaY * WHEEL_ZOOM_RATE)));
    view.panX = e.clientX - before.x * view.zoom;
    view.panY = e.clientY - before.y * view.zoom;
    applyView();
    wheeling = true;
    interactionChanged();
    clearTimeout(wheelTimer);
    wheelTimer = window.setTimeout(() => {
      wheeling = false;
      interactionChanged();
    }, WHEEL_IDLE_MS);
  },
  { passive: false },
);

// ---------------------------------------------------------------------------
// Frame meter: a native rAF loop; the counter shows the last second, and
// start()/stop() record every interval in between for the measuring script.

export type FrameStats = {
  frames: number;
  durationMs: number;
  meanFps: number;
  p95FrameMs: number;
  maxFrameMs: number;
  over33: number;
  inputEvents: number;
  inputDelayP95Ms: number;
};

const recentFrames: number[] = [];
let recording: number[] | null = null;
let lastFrame = 0;
let lastMeterPaint = 0;
let figureCallbacksAtLastPaint = 0;

function meterLoop(t: number): void {
  if (lastFrame) {
    const dt = t - lastFrame;
    recording?.push(dt);
  }
  lastFrame = t;
  recentFrames.push(t);
  while (recentFrames.length && recentFrames[0] < t - 1000) recentFrames.shift();
  if (t - lastMeterPaint >= 500) {
    const span = recentFrames.length > 1 ? recentFrames[recentFrames.length - 1] - recentFrames[0] : 0;
    const fps = span > 0 ? ((recentFrames.length - 1) * 1000) / span : 0;
    const figureRate = ((figureCallbacks - figureCallbacksAtLastPaint) * 1000) / Math.max(1, t - lastMeterPaint);
    figureCallbacksAtLastPaint = figureCallbacks;
    lastMeterPaint = t;
    const c = counts();
    meterEl.textContent =
      `${fps.toFixed(0)} fps\n` +
      `Zoom ${view.zoom.toFixed(2)}×\n` +
      `Live ${c.live}, snapshot ${c.snapshot}, unmounted ${c.none}\n` +
      `Figure frames ${figureRate.toFixed(0)}/s\n` +
      `Fallbacks: pause ${FALLBACKS.pause ? "on" : "off"}, unmount ${FALLBACKS.unmount ? "on" : "off"}, ` +
      `snapshot ${FALLBACKS.snapshotBelowZoom === null ? "off" : `below ${FALLBACKS.snapshotBelowZoom}×`}\n` +
      `Layers: ${LAYERS}`;
  }
  nativeRaf(meterLoop);
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
}

function stats(intervals: number[], delays: number[]): FrameStats {
  const durationMs = intervals.reduce((sum, dt) => sum + dt, 0);
  return {
    frames: intervals.length,
    durationMs,
    meanFps: durationMs > 0 ? (intervals.length * 1000) / durationMs : 0,
    p95FrameMs: p95(intervals),
    maxFrameMs: intervals.length ? Math.max(...intervals) : 0,
    over33: intervals.filter((dt) => dt > 33).length,
    inputEvents: delays.length,
    inputDelayP95Ms: p95(delays),
  };
}

function counts(): { live: number; snapshot: number; none: number } {
  const c = { live: 0, snapshot: 0, none: 0 };
  for (const f of figures) c[f.state]++;
  return c;
}

// ---------------------------------------------------------------------------
// Start

async function boot(): Promise<void> {
  const response = await fetch("/e2e/fixtures/perf-200.schloopy.json");
  const result = loadDiagram(await response.json());
  if (!result.ok) throw new Error(result.error);

  const placed = result.diagram.nodes.flatMap((node) => {
    const icon = iconsById.get(node.iconId);
    return icon ? [{ node, icon }] : [];
  });
  placed.sort((a, b) =>
    compareDepth({ tile: a.node.tile, size: a.icon.footprint }, { tile: b.node.tile, size: b.icon.footprint }),
  );

  if (FALLBACKS.snapshotBelowZoom !== null) {
    const used = [...new Set(placed.map((p) => p.icon))];
    for (const icon of used) snapshots.set(icon.id, await buildSnapshot(icon));
  }

  for (const { node, icon } of placed) {
    const host = document.createElement("div");
    host.className = "figure-host";
    if (LAYER_HOSTS) host.style.willChange = "transform";
    const box = figureBox(node, icon);
    host.style.width = `${box.w}px`;
    host.style.height = `${box.h}px`;
    const f: Figure = { node, icon, host, box, state: "none" };
    placeHost(f);
    worldEl.append(host);
    figures.push(f);
  }

  if (LAYER_WORLD) worldEl.style.willChange = "transform";
  centre(1);
  if (FALLBACKS.unmount || FALLBACKS.snapshotBelowZoom !== null) reconcile();
  else figures.forEach(mountLive);

  await Promise.all(figures.filter((f) => f.state === "live").map((f) => waitForSvg(f.host)));
  nativeRaf(meterLoop);
}

const ready = boot();

const api = {
  ready,
  fallbacks: FALLBACKS,
  layers: LAYERS,
  start(): void {
    recording = [];
    inputDelays = [];
  },
  stop(): FrameStats {
    const result = stats(recording ?? [], inputDelays ?? []);
    recording = null;
    inputDelays = null;
    return result;
  },
  /** Figure rAF callbacks per second, counted over `ms`. */
  async figureFramesPerSecond(ms: number): Promise<number> {
    const before = figureCallbacks;
    await new Promise((resolve) => setTimeout(resolve, ms));
    return ((figureCallbacks - before) * 1000) / ms;
  },
  view: () => ({ ...view }),
  setView(next: { panX: number; panY: number; zoom: number }): void {
    Object.assign(view, next);
    applyView();
  },
  centre,
  fitZoom,
  counts,
  /** Screen centre of the figure whose box centre is nearest the viewport centre. */
  figureNearCentre(): { x: number; y: number } {
    const cx = viewportEl.clientWidth / 2;
    const cy = viewportEl.clientHeight / 2;
    let best = { x: cx, y: cy, d: Infinity };
    for (const f of figures) {
      const x = view.panX + (f.box.x + f.box.w / 2) * view.zoom;
      const y = view.panY + (f.box.y + f.box.h / 2) * view.zoom;
      const d = Math.hypot(x - cx, y - cy);
      if (d < best.d) best = { x, y, d };
    }
    return { x: best.x, y: best.y };
  },
};

export type PerfApi = typeof api;

declare global {
  interface Window {
    __perf: PerfApi;
  }
}

window.__perf = api;
