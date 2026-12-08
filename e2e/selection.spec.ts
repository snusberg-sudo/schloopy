import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/two-nodes.schloopy.json", import.meta.url), "utf8"));
// With this pan the router (tile 0,0) is centred at canvas (700, 264) and the other node (tile 4,0) at (956, 392).
const loaded = { ...fixture, view: { panX: 700, panY: 200, zoom: 1 } };
const ROUTER = { x: 700, y: 264 };
const OTHER = { x: 956, y: 392 };
/** Empty ground to the right of the library panel. */
const EMPTY = { x: 400, y: 600 };
/** One world tile along x is (64, 32) canvas px; along y it is (-64, 32). */
const tilesX = (n: number) => ({ dx: 64 * n, dy: 32 * n });
const tilesY = (n: number) => ({ dx: -64 * n, dy: 32 * n });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);
  await page.evaluate((json) => window.__schloopy!.load(json), loaded);
});

const canvas = (page: Page) => page.getByTestId("canvas");
const node = (page: Page, id: string) => page.locator(`[data-node-id='${id}']`);
const selected = (page: Page) => page.locator("[data-node-id][data-selected='true']");
const tileOf = (page: Page, id: string) => node(page, id).getAttribute("data-tile");

/** Mouse helpers in canvas px. */
async function origin(page: Page) {
  const box = (await canvas(page).boundingBox())!;
  return (p: { x: number; y: number }) => ({ x: box.x + p.x, y: box.y + p.y });
}

async function drag(page: Page, from: { x: number; y: number }, by: { dx: number; dy: number }, opts: { release?: boolean } = {}) {
  const at = await origin(page);
  const a = at(from);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + by.dx / 2, a.y + by.dy / 2, { steps: 4 });
  await page.mouse.move(a.x + by.dx, a.y + by.dy, { steps: 4 });
  if (opts.release !== false) await page.mouse.up();
}

async function click(page: Page, p: { x: number; y: number }, modifiers: ("Shift")[] = []) {
  const at = await origin(page);
  for (const m of modifiers) await page.keyboard.down(m);
  await page.mouse.click(at(p).x, at(p).y);
  for (const m of modifiers) await page.keyboard.up(m);
}

test("clicking a node selects it, outlines its footprint and deselects on empty canvas", async ({ page }) => {
  await click(page, ROUTER);
  await expect(selected(page)).toHaveCount(1);
  await expect(node(page, "router-1")).toHaveAttribute("data-selected", "true");
  await expect(page.getByTestId("selection-footprint")).toHaveCount(1);
  await expect(page.getByTestId("selection-footprint").locator("polygon")).toHaveCSS("stroke-width", "1.5px");
  await click(page, OTHER);
  await expect(node(page, "gone-1")).toHaveAttribute("data-selected", "true");
  await expect(selected(page)).toHaveCount(1);
  await click(page, EMPTY);
  await expect(selected(page)).toHaveCount(0);
  await expect(page.getByTestId("selection-footprint")).toHaveCount(0);
});

test("shift-click adds a second node and toggles one off", async ({ page }) => {
  await click(page, ROUTER);
  await click(page, OTHER, ["Shift"]);
  await expect(selected(page)).toHaveCount(2);
  await click(page, ROUTER, ["Shift"]);
  await expect(selected(page)).toHaveCount(1);
  await expect(node(page, "gone-1")).toHaveAttribute("data-selected", "true");
});

test("a marquee selects the items whose centre it covers; shift adds", async ({ page }) => {
  await drag(page, { x: 400, y: 120 }, { dx: 800, dy: 480 });
  await expect(selected(page)).toHaveCount(2);
  await click(page, EMPTY);
  await expect(selected(page)).toHaveCount(0);

  // Covers the router's centre (700, 264) but not the other node's (956, 392).
  await drag(page, { x: 400, y: 120 }, { dx: 400, dy: 240 });
  await expect(selected(page)).toHaveCount(1);
  await expect(node(page, "router-1")).toHaveAttribute("data-selected", "true");
  // Shift-marquee over the other node only adds it.
  await page.keyboard.down("Shift");
  await drag(page, { x: 900, y: 330 }, { dx: 120, dy: 120 });
  await page.keyboard.up("Shift");
  await expect(selected(page)).toHaveCount(2);
});

test("the marquee shows while dragging and goes on release", async ({ page }) => {
  await drag(page, { x: 400, y: 120 }, { dx: 200, dy: 100 }, { release: false });
  await expect(page.getByTestId("marquee")).toHaveCount(1);
  await page.mouse.up();
  await expect(page.getByTestId("marquee")).toHaveCount(0);
});

test("dragging a node by 3 tiles moves it, and Cmd/Ctrl+Z restores it in one step", async ({ page }) => {
  await drag(page, OTHER, tilesX(3), { release: false });
  const ghost = page.getByTestId("move-ghost");
  await expect(ghost).toHaveCount(1);
  await expect(ghost).toHaveAttribute("data-ok", "true");
  await expect(ghost).toHaveAttribute("data-tile", "7,0");
  // Nothing moves until release.
  expect(await tileOf(page, "gone-1")).toBe("4,0");
  await page.mouse.up();
  await expect(ghost).toHaveCount(0);
  await expect(node(page, "gone-1")).toHaveAttribute("data-tile", "7,0");
  await expect(node(page, "gone-1")).toHaveAttribute("data-selected", "true");

  await page.keyboard.press("ControlOrMeta+z");
  await expect(node(page, "gone-1")).toHaveAttribute("data-tile", "4,0");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(node(page, "gone-1")).toHaveAttribute("data-tile", "7,0");
});

test("a whole selection moves together as one undo step", async ({ page }) => {
  await click(page, ROUTER);
  await click(page, OTHER, ["Shift"]);
  await drag(page, ROUTER, tilesY(3));
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "0,3");
  await expect(node(page, "gone-1")).toHaveAttribute("data-tile", "4,3");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "0,0");
  await expect(node(page, "gone-1")).toHaveAttribute("data-tile", "4,0");
});

test("dragging onto another node shows a danger ghost and snaps back on release", async ({ page }) => {
  await drag(page, ROUTER, tilesX(3), { release: false });
  await expect(page.getByTestId("move-ghost")).toHaveAttribute("data-ok", "false");
  await page.mouse.up();
  await expect(page.getByTestId("move-ghost")).toHaveCount(0);
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "0,0");
  // The refused move left no history entry: Undo has nothing to restore.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "0,0");
  expect(await page.evaluate(() => window.__schloopy!.getDiagram().nodes.length)).toBe(2);
});

test("Escape cancels a drag", async ({ page }) => {
  await drag(page, OTHER, tilesX(3), { release: false });
  await expect(page.getByTestId("move-ghost")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("move-ghost")).toHaveCount(0);
  await page.mouse.up();
  await expect(node(page, "gone-1")).toHaveAttribute("data-tile", "4,0");
});

test("a press that barely moves is a click, not a move", async ({ page }) => {
  await drag(page, OTHER, { dx: 2, dy: 1 });
  await expect(node(page, "gone-1")).toHaveAttribute("data-tile", "4,0");
  await expect(node(page, "gone-1")).toHaveAttribute("data-selected", "true");
});

test("space+drag and middle-drag pan over a node without selecting or moving it", async ({ page }) => {
  const world = page.getByTestId("world");
  await page.keyboard.down("Space");
  await drag(page, ROUTER, { dx: 60, dy: 40 });
  await page.keyboard.up("Space");
  await expect(world).toHaveAttribute("data-pan", "760,240");
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "0,0");
  await expect(selected(page)).toHaveCount(0);

  const at = await origin(page);
  const start = at({ x: ROUTER.x + 60, y: ROUTER.y + 40 });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(start.x + 30, start.y + 20, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await expect(world).toHaveAttribute("data-pan", "790,260");
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "0,0");
  await expect(selected(page)).toHaveCount(0);
});
