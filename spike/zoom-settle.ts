/**
 * Throwaway measurement (Task 8; not part of the test suite) of the zoom-gated
 * figure layer hint: figure hosts get `will-change: transform` only while
 * view.zoom <= PERF_POLICY.layerMaxZoom.
 *
 * It loads the 200-figure fixture into the real app through window.__schloopy
 * and measures:
 *
 *   (a) WebKit: the longest native frame interval during a wheel-zoom burst that
 *       crosses layerMaxZoom upwards (200 layers dropped) and downwards (200
 *       layers created), against bursts of the same length that cross nothing;
 *   (b) Chromium and WebKit: a screenshot crop of one figure at ~2.6x as built,
 *       with the hint forced on, and with no layers at all (the sharp
 *       reference), scored by mean absolute Laplacian (higher = sharper).
 *
 * Pan, drag and idle at fixed zooms without the hint come from
 * `spike/measure.ts --combos pause --layers none --zooms 1.5,2,3`.
 *
 *   npm run dev   # in another shell
 *   npx tsx spike/zoom-settle.ts [--runs 5] [--out <dir for PNGs>] [--headless]
 *
 * Results: docs/superpowers/notes/2026-12-08-perf-spike.md, Decisions (f).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, webkit, type Browser, type BrowserType, type Page } from "@playwright/test";
import { PERF_POLICY } from "../src/canvas/perfPolicy";

const BASE = `${process.env.SPIKE_BASE ?? "http://localhost:5173"}/`;
const VIEWPORT = { width: 1440, height: 900 };
const NOTCH_GAP_MS = 30;
const SETTLE_WAIT_MS = 1000;
/** Figure to zoom on and crop: Terrain at tile (3,0), not playing and not self-animating. */
const TARGET_ICON = "hairline/terrain";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const runs = Number(arg("runs") ?? "5");
const outDir = arg("out");
const headless = process.argv.includes("--headless");

const fixtureText = readFileSync(new URL("../e2e/fixtures/perf-200.schloopy.json", import.meta.url), "utf8");
const fixtureAt = (zoom: number) => ({ ...JSON.parse(fixtureText), view: { panX: 720, panY: 120, zoom } });

type Variant = "as built" | "hint forced" | "no layers";
const VARIANT_CSS: Record<Variant, string> = {
  "as built": "",
  "hint forced": ".node-layer .node__figure { will-change: transform !important; }",
  "no layers": ".node-layer .node__figure { will-change: auto !important; }",
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Probe = { frames: number[]; layeredFlips: number };
declare global {
  interface Window {
    __probe: Probe;
  }
}

async function open(browser: Browser, zoom: number, variant: Variant = "as built"): Promise<Page> {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 });
  const page = await context.newPage();
  // tsx compiles named functions with an __name helper that page.evaluate cannot see.
  await page.addInitScript({ content: "window.__name = (f) => f;" });
  // Runs before the app, so it captures the native rAF (the app wraps it for figures).
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const probe: Probe = { frames: [], layeredFlips: 0 };
    window.__probe = probe;
    const loop = () => {
      probe.frames.push(performance.now());
      raf(loop);
    };
    raf(loop);
    const waitForLayer = new MutationObserver(() => {
      const layer = document.querySelector(".node-layer");
      if (!layer) return;
      waitForLayer.disconnect();
      new MutationObserver(() => probe.layeredFlips++).observe(layer, {
        attributes: true,
        attributeFilter: ["data-layered"],
      });
    });
    waitForLayer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(BASE);
  await page.waitForFunction(() => window.__schloopy !== undefined);
  if (VARIANT_CSS[variant]) await page.addStyleTag({ content: VARIANT_CSS[variant] });
  await page.evaluate((json) => window.__schloopy!.load(json), fixtureAt(zoom));
  await page.waitForFunction(() => document.querySelectorAll("[data-figure-host] svg").length >= 200, null, {
    timeout: 30000,
  });
  await sleep(1500);
  return page;
}

const target = (page: Page) => page.locator(`[data-icon-id="${TARGET_ICON}"] [data-figure-host]`).first();
const zoomOf = async (page: Page) => Number(await page.getByTestId("world").getAttribute("data-zoom"));

/** Wheels `notches` times over the target (negative = zoom out); returns the longest frame and layer flips. */
async function burst(page: Page, notches: number): Promise<{ maxFrameMs: number; flips: number; to: number }> {
  const box = await target(page).boundingBox();
  if (!box) throw new Error("target figure has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await page.evaluate(() => ({ t: performance.now(), flips: window.__probe.layeredFlips }));
  for (let i = 0; i < Math.abs(notches); i++) {
    await page.mouse.wheel(0, notches > 0 ? -100 : 100);
    await sleep(NOTCH_GAP_MS);
  }
  await sleep(400); // past the 150 ms idle timer and the release of held figure frames
  const after = await page.evaluate((from) => {
    const { frames, layeredFlips } = window.__probe;
    let max = 0;
    for (let i = 1; i < frames.length; i++) {
      if (frames[i]! >= from) max = Math.max(max, frames[i]! - frames[i - 1]!);
    }
    return { max, flips: layeredFlips };
  }, before.t);
  await page.mouse.move(5, 5);
  await sleep(SETTLE_WAIT_MS);
  return { maxFrameMs: after.max, flips: after.flips - before.flips, to: await zoomOf(page) };
}

async function measureCrossing(): Promise<void> {
  const browser = await webkit.launch({ headless });
  const max = PERF_POLICY.layerMaxZoom;
  const notches = 6; // ×1.1 each: 0.75·max -> 1.33·max crosses max once
  console.log(`\n## WebKit (${headless ? "headless" : "headed"}), wheel bursts of ${notches} notches, layerMaxZoom ${max}`);
  console.log("| Burst | Run | Zoom | Layer flips | Max frame (ms) |");
  console.log("| --- | --- | --- | --- | --- |");
  const bursts = [
    { name: "in, crossing", start: max * 0.75 },
    { name: "in, control (above)", start: max * 1.5 },
  ];
  for (const b of bursts) {
    for (let run = 1; run <= runs; run++) {
      const page = await open(browser, b.start);
      const from = await zoomOf(page);
      const up = await burst(page, notches);
      const down = await burst(page, -notches);
      const outName = b.name.replace("in", "out");
      console.log(`| ${b.name} | ${run} | ${from.toFixed(2)}→${up.to.toFixed(2)} | ${up.flips} | ${up.maxFrameMs.toFixed(1)} |`);
      console.log(`| ${outName} | ${run} | ${up.to.toFixed(2)}→${down.to.toFixed(2)} | ${down.flips} | ${down.maxFrameMs.toFixed(1)} |`);
      await page.context().close();
    }
  }
  await browser.close();
}

/** Mean absolute 4-neighbour Laplacian of the luminance: higher is sharper. */
async function sharpness(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, img.width, img.height);
    const lum = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      return 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    };
    let sum = 0;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        sum += Math.abs(4 * lum(x, y) - lum(x - 1, y) - lum(x + 1, y) - lum(x, y - 1) - lum(x, y + 1));
      }
    }
    return sum / ((width - 2) * (height - 2));
  }, png.toString("base64"));
}

async function measureSharpness(type: BrowserType, name: string): Promise<void> {
  const browser = await type.launch({ headless });
  console.log(`\n## ${name} (${headless ? "headless" : "headed"}), figure crop after zooming 1× → ~2.6×`);
  console.log("| Variant | Zoom | Hint on hosts | Crop (css px) | Sharpness (mean abs Laplacian) |");
  console.log("| --- | --- | --- | --- | --- |");
  for (const variant of ["no layers", "as built", "hint forced"] as const) {
    const page = await open(browser, 1, variant);
    await burst(page, 10); // 1.1^10 ≈ 2.59
    const box = (await target(page).boundingBox())!;
    const clip = {
      x: Math.max(0, box.x),
      y: Math.max(0, box.y),
      width: Math.min(box.width, VIEWPORT.width - Math.max(0, box.x)),
      height: Math.min(box.height, VIEWPORT.height - Math.max(0, box.y)),
    };
    const png = await page.screenshot({ clip });
    if (outDir) {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, `${name.toLowerCase()}-${variant.replace(" ", "-")}.png`), png);
    }
    const hint = await target(page).evaluate((el) => getComputedStyle(el).willChange);
    console.log(
      `| ${variant} | ${(await zoomOf(page)).toFixed(2)} | ${hint} | ${Math.round(clip.width)}×${Math.round(clip.height)} | ${(await sharpness(page, png)).toFixed(3)} |`,
    );
    await page.context().close();
  }
  await browser.close();
}

await measureCrossing();
await measureSharpness(chromium, "Chromium");
await measureSharpness(webkit, "WebKit");
