/**
 * Measures spike/perf.html with Playwright. Needs the dev server (npm run dev).
 *
 *   npx tsx spike/measure.ts --browser chromium|webkit [--headless] [--dpr 2]
 *                            [--combos none,pause,pause+unmount,all] [--layers none|world|hosts|both]
 *                            [--offscreen] [--zooms 1.5,2,3]
 *
 * --zooms replaces the default scenarios with idle, pan and drag at each listed zoom.
 *
 * Each fallback combination gets a fresh page; each scenario reads frame stats
 * from window.__perf. Prints one JSON line per result and a Markdown table.
 */
import { chromium, webkit, type Browser, type Page } from "@playwright/test";
import type { FrameStats } from "./perf";

const BASE = `${process.env.SPIKE_BASE ?? "http://localhost:5173"}/spike/perf.html`;
const VIEWPORT = { width: 1440, height: 900 };
const SCENARIO_MS = 5000;
const SETTLE_MS = 1500;

const COMBOS: Record<string, string> = {
  none: "",
  pause: "pause=1",
  "pause+unmount": "pause=1&unmount=1",
  all: "pause=1&unmount=1&snapshot=0.5",
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const browserName = arg("browser") ?? "chromium";
const headless = process.argv.includes("--headless");
const dpr = Number(arg("dpr") ?? "2");
const combos = (arg("combos") ?? Object.keys(COMBOS).join(",")).split(",");
const offscreen = process.argv.includes("--offscreen");
const layers = arg("layers") ?? "none";
const zooms = arg("zooms")?.split(",").map(Number);

type Row = { browser: string; combo: string; scenario: string } & FrameStats;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function record(page: Page, drive: () => Promise<void>): Promise<FrameStats> {
  await page.evaluate(() => window.__perf.start());
  await drive();
  return page.evaluate(() => window.__perf.stop());
}

async function centre(page: Page, zoom: number | "fit"): Promise<void> {
  await page.evaluate((z) => window.__perf.centre(z === "fit" ? window.__perf.fitZoom() : z), zoom);
  await sleep(SETTLE_MS);
}

/** Moves the pressed mouse round a circle for SCENARIO_MS. */
async function circle(page: Page, from: { x: number; y: number }, radius: number): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < SCENARIO_MS) {
    const a = ((Date.now() - t0) / 2000) * 2 * Math.PI;
    await page.mouse.move(from.x + radius * Math.sin(a), from.y - radius * (1 - Math.cos(a)));
    await sleep(8);
  }
}

async function idle(page: Page): Promise<FrameStats> {
  return record(page, () => sleep(SCENARIO_MS));
}

async function pan(page: Page): Promise<FrameStats> {
  const start = { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const s = await record(page, () => circle(page, start, 250));
  await page.mouse.up();
  return s;
}

async function drag(page: Page): Promise<FrameStats> {
  const start = await page.evaluate(() => window.__perf.figureNearCentre());
  await page.mouse.move(start.x, start.y);
  await page.keyboard.down("Alt");
  await page.mouse.down();
  const s = await record(page, () => circle(page, start, 200));
  await page.mouse.up();
  await page.keyboard.up("Alt");
  return s;
}

/** Wheel zoom from 0.25× to 3× at the viewport centre. */
async function zoomSweep(page: Page): Promise<FrameStats> {
  await centre(page, 0.25);
  await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
  return record(page, async () => {
    while ((await page.evaluate(() => window.__perf.view().zoom)) < 3) {
      await page.mouse.wheel(0, -10);
      await sleep(8);
    }
  });
}

async function measureCombo(browser: Browser, combo: string): Promise<Row[]> {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: dpr });
  page.on("pageerror", (e) => console.error(`[page error] ${e.message}`));
  await page.goto(`${BASE}?${COMBOS[combo]}&layers=${layers}`);
  await page.waitForFunction(() => window.__perf !== undefined);
  await page.evaluate(() => window.__perf.ready);

  const rows: Row[] = [];
  const run = async (scenario: string, zoom: number | "fit" | null, fn: (p: Page) => Promise<FrameStats>) => {
    if (zoom !== null) await centre(page, zoom);
    const s = await fn(page);
    const row = { browser: label(), combo, scenario, ...s };
    console.log(JSON.stringify(row));
    rows.push(row);
  };
  if (zooms) {
    for (const z of zooms) {
      await run(`idle @${z}×`, z, idle);
      await run(`pan @${z}×`, z, pan);
      await run(`drag @${z}×`, z, drag);
    }
    await page.close();
    return rows;
  }
  await run("idle @1×", 1, idle);
  await run("pan @1×", 1, pan);
  await run("drag @1×", 1, drag);
  await run("zoom 0.25→3×", null, zoomSweep);
  await run("idle @fit (all 200 in view)", "fit", idle);
  await run("pan @fit (all 200 in view)", "fit", pan);
  await page.close();
  return rows;
}

/** One unrecorded pass so the first combination does not pay for browser start-up (GPU process, caches). */
async function warmUp(browser: Browser): Promise<void> {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: dpr });
  await page.goto(`${BASE}?layers=${layers}`);
  await page.waitForFunction(() => window.__perf !== undefined);
  await page.evaluate(() => window.__perf.ready);
  await centre(page, 1);
  await pan(page);
  await zoomSweep(page);
  await page.close();
}

/** Figure rAF callbacks per second with figures in view, then with all of them panned out of view. */
async function measureOffscreen(browser: Browser): Promise<void> {
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: dpr });
  await page.goto(`${BASE}?layers=${layers}`);
  await page.waitForFunction(() => window.__perf !== undefined);
  await page.evaluate(() => window.__perf.ready);
  await centre(page, "fit");
  const inView = await page.evaluate(() => window.__perf.figureFramesPerSecond(3000));
  await page.evaluate(() => {
    const v = window.__perf.view();
    window.__perf.setView({ ...v, panX: v.panX + 20000 });
  });
  await sleep(SETTLE_MS);
  const outOfView = await page.evaluate(() => window.__perf.figureFramesPerSecond(3000));
  await centre(page, 1);
  const backAt1 = await page.evaluate(() => window.__perf.figureFramesPerSecond(3000));
  console.log(JSON.stringify({ browser: label(), offscreen: { inView, outOfView, backAt1 } }));
  await page.close();
}

function label(): string {
  return `${browserName}${headless ? " (headless)" : ""} @${dpr}x, layers ${layers}`;
}

function table(rows: Row[]): string {
  const lines = [
    "| Browser | Fallbacks | Scenario | Mean fps | p95 frame (ms) | Max frame (ms) | Frames > 33 ms | Duration (s) | Input events | p95 input delay (ms) |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.browser} | ${r.combo} | ${r.scenario} | ${r.meanFps.toFixed(1)} | ${r.p95FrameMs.toFixed(1)} | ` +
        `${r.maxFrameMs.toFixed(1)} | ${r.over33} | ${(r.durationMs / 1000).toFixed(1)} | ${r.inputEvents} | ` +
        `${r.inputEvents ? r.inputDelayP95Ms.toFixed(1) : "–"} |`,
    );
  }
  return lines.join("\n");
}

async function main(): Promise<void> {
  const type = browserName === "webkit" ? webkit : chromium;
  const browser = await type.launch({ headless });
  try {
    if (offscreen) {
      await measureOffscreen(browser);
      return;
    }
    await warmUp(browser);
    const rows: Row[] = [];
    for (const combo of combos) {
      if (!(combo in COMBOS)) throw new Error(`unknown combo ${combo}`);
      rows.push(...(await measureCombo(browser, combo)));
    }
    console.log(`\n${table(rows)}`);
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
