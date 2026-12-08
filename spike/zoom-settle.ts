/**
 * Throwaway measurement for Task 8 (not part of the test suite): what does the
 * post-zoom layer refresh cost, and does it buy sharpness?
 *
 * After a wheel-zoom burst settles, the canvas drops `will-change` from every
 * figure host for one frame and restores it, so Chromium re-rasterises the
 * layers at the new scale. This script loads the 200-figure fixture into the
 * real app through window.__schloopy, zooms in, and measures:
 *
 *   (a) headed WebKit: the longest native frame interval around the settle,
 *       with the refresh and with it neutralised by an injected style;
 *   (b) Chromium (and WebKit): a screenshot crop of one figure at ~2.6x, with
 *       the refresh, without it, with no layers at all (the sharp reference)
 *       and with translateZ(0) promotion instead of the hint, scored by mean
 *       absolute Laplacian (higher = sharper);
 *   --drop-length: Chromium sharpness after dropping the hint by hand for
 *       0 ms to 1 s before restoring it, and with it never restored.
 *
 *   npm run dev   # in another shell
 *   npx tsx spike/zoom-settle.ts [--runs 3] [--out <dir for PNGs>] [--headless] [--drop-length]
 *
 * Results: docs/superpowers/notes/2026-12-08-perf-spike.md, "Zoom settle (Task 8)".
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, webkit, type Browser, type BrowserType, type Page } from "@playwright/test";

const BASE = "http://localhost:5173/";
const VIEWPORT = { width: 1440, height: 900 };
const NOTCHES = 10; // 1.1^10 ≈ 2.59x
const NOTCH_GAP_MS = 30;
const SETTLE_WAIT_MS = 1000;
/** Figure to zoom on and crop: Terrain at tile (3,0), not playing and not self-animating. */
const TARGET_ICON = "hairline/terrain";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const runs = Number(arg("runs") ?? "3");
const outDir = arg("out");
const headless = process.argv.includes("--headless");

const fixture = JSON.parse(
  readFileSync(new URL("../e2e/fixtures/perf-200.schloopy.json", import.meta.url), "utf8"),
) as { view: unknown };
fixture.view = { panX: 720, panY: 120, zoom: 1 };

type Variant = "refresh" | "no-refresh" | "no-layers" | "translateZ";
const VARIANT_CSS: Record<Variant, string> = {
  refresh: "",
  "no-refresh": ".node-layer[data-layered][data-reraster] .node__figure { will-change: transform !important; }",
  "no-layers": ".node-layer .node__figure { will-change: auto !important; }",
  // A different layer promotion, for comparison: not a will-change hint.
  translateZ: ".node-layer .node__figure { will-change: auto !important; transform: translateZ(0); }",
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Probe = { frames: number[]; lastWheel: number; reraster: { on: number[]; off: number[] } };
declare global {
  interface Window {
    __probe: Probe;
  }
}

async function open(browser: Browser, variant: Variant): Promise<Page> {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 });
  const page = await context.newPage();
  // tsx compiles named functions with an __name helper that page.evaluate cannot see.
  await page.addInitScript({ content: "window.__name = (f) => f;" });
  // Runs before the app, so it captures the native rAF (the app wraps it for figures).
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const probe: Probe = { frames: [], lastWheel: 0, reraster: { on: [], off: [] } };
    window.__probe = probe;
    const loop = () => {
      probe.frames.push(performance.now());
      raf(loop);
    };
    raf(loop);
    window.addEventListener("wheel", () => (probe.lastWheel = performance.now()), { capture: true });
    const waitForLayer = new MutationObserver(() => {
      const layer = document.querySelector(".node-layer");
      if (!layer) return;
      waitForLayer.disconnect();
      new MutationObserver(() => {
        (layer.hasAttribute("data-reraster") ? probe.reraster.on : probe.reraster.off).push(performance.now());
      }).observe(layer, { attributes: true, attributeFilter: ["data-reraster"] });
    });
    waitForLayer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(BASE);
  await page.waitForFunction(() => window.__schloopy !== undefined);
  if (VARIANT_CSS[variant]) await page.addStyleTag({ content: VARIANT_CSS[variant] });
  await page.evaluate((json) => window.__schloopy!.load(json), fixture);
  await page.waitForFunction(() => document.querySelectorAll("[data-figure-host] svg").length >= 200, null, {
    timeout: 30000,
  });
  await sleep(1500);
  return page;
}

const target = (page: Page) => page.locator(`[data-icon-id="${TARGET_ICON}"] [data-figure-host]`).first();

async function zoomIn(page: Page): Promise<void> {
  const box = await target(page).boundingBox();
  if (!box) throw new Error("target figure has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < NOTCHES; i++) {
    await page.mouse.wheel(0, -100);
    await sleep(NOTCH_GAP_MS);
  }
  await page.mouse.move(5, 5); // off the figure, so nothing reacts to the pointer
  await sleep(SETTLE_WAIT_MS);
}

type SettleStats = { maxSettleMs: number; maxBurstMs: number; maxIdleMs: number; refreshes: number };

async function settleStats(page: Page): Promise<SettleStats> {
  return page.evaluate(() => {
    const { frames, lastWheel, reraster } = window.__probe;
    const intervals = (from: number, to: number) => {
      const out: number[] = [];
      for (let i = 1; i < frames.length; i++) {
        if (frames[i]! >= from && frames[i]! <= to) out.push(frames[i]! - frames[i - 1]!);
      }
      return out;
    };
    const max = (xs: number[]) => (xs.length ? Math.max(...xs) : 0);
    return {
      // The settle: from 100 ms after the last wheel (the timer fires at 150) to 700 ms after.
      maxSettleMs: max(intervals(lastWheel + 100, lastWheel + 700)),
      maxBurstMs: max(intervals(lastWheel - 300, lastWheel + 100)),
      maxIdleMs: max(intervals(lastWheel + 700, lastWheel + 1000)),
      refreshes: reraster.on.length,
    };
  });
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

async function measureWebkit(): Promise<void> {
  const browser = await webkit.launch({ headless });
  console.log(`\n## WebKit (${headless ? "headless" : "headed"}), settle frames, ${runs} runs per variant`);
  console.log("| Variant | Run | Max frame, burst (ms) | Max frame, settle (ms) | Max frame, after (ms) | Refreshes |");
  console.log("| --- | --- | --- | --- | --- | --- |");
  for (const variant of ["refresh", "no-refresh"] as const) {
    for (let run = 1; run <= runs; run++) {
      const page = await open(browser, variant);
      await zoomIn(page);
      const s = await settleStats(page);
      console.log(
        `| ${variant} | ${run} | ${s.maxBurstMs.toFixed(1)} | ${s.maxSettleMs.toFixed(1)} | ${s.maxIdleMs.toFixed(1)} | ${s.refreshes} |`,
      );
      await page.context().close();
    }
  }
  await browser.close();
}

async function measureSharpness(type: BrowserType, name: string): Promise<void> {
  const browser = await type.launch({ headless });
  console.log(`\n## ${name} (${headless ? "headless" : "headed"}), figure crop at ~2.6x`);
  console.log("| Variant | Zoom | Crop (css px) | Sharpness (mean abs Laplacian) | Refreshes |");
  console.log("| --- | --- | --- | --- | --- |");
  for (const variant of ["no-layers", "refresh", "no-refresh", "translateZ"] as const) {
    const page = await open(browser, variant);
    await zoomIn(page);
    const zoom = await page.getByTestId("world").getAttribute("data-zoom");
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
      writeFileSync(join(outDir, `${name.toLowerCase()}-${variant}.png`), png);
    }
    const s = await settleStats(page);
    console.log(
      `| ${variant} | ${Number(zoom).toFixed(2)} | ${Math.round(clip.width)}×${Math.round(clip.height)} | ${(await sharpness(page, png)).toFixed(3)} | ${s.refreshes} |`,
    );
    await page.context().close();
  }
  await browser.close();
}

async function crop(page: Page): Promise<Buffer> {
  const box = (await target(page).boundingBox())!;
  return page.screenshot({
    clip: {
      x: Math.max(0, box.x),
      y: Math.max(0, box.y),
      width: Math.min(box.width, VIEWPORT.width - Math.max(0, box.x)),
      height: Math.min(box.height, VIEWPORT.height - Math.max(0, box.y)),
    },
  });
}

/** After the settle (refresh neutralised), drop will-change by hand for `ms` and restore it. */
async function measureDropLength(type: BrowserType, name: string): Promise<void> {
  const browser = await type.launch({ headless });
  console.log(`\n## ${name}: sharpness after a manual drop of will-change for N ms, then restore`);
  console.log("| Drop | Sharpness right after restore | Sharpness 1 s later |");
  console.log("| --- | --- | --- |");
  for (const ms of [0, 16, 50, 100, 250, 1000, -1]) {
    const page = await open(browser, "no-refresh");
    await zoomIn(page);
    if (ms !== 0) {
      await page.evaluate(async (dropMs) => {
        const style = document.createElement("style");
        style.textContent = ".node-layer .node__figure { will-change: auto !important; }";
        document.head.append(style);
        await new Promise((r) => setTimeout(r, Math.max(0, dropMs)));
        if (dropMs >= 0) style.remove();
      }, ms);
    }
    await sleep(50);
    const now = await sharpness(page, await crop(page));
    await sleep(1000);
    const later = await sharpness(page, await crop(page));
    console.log(`| ${ms === -1 ? "never restored" : `${ms} ms`} | ${now.toFixed(3)} | ${later.toFixed(3)} |`);
    await page.context().close();
  }
  await browser.close();
}

if (process.argv.includes("--drop-length")) {
  await measureDropLength(chromium, "Chromium");
} else {
  await measureWebkit();
  await measureSharpness(chromium, "Chromium");
  await measureSharpness(webkit, "WebKit");
}
