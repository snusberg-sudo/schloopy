import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/two-nodes.schloopy.json", import.meta.url), "utf8"));
// With this pan the router (tile 0,0) is centred at canvas (700, 264) and the other node (tile 4,0) at (956, 392).
const view = { panX: 700, panY: 200, zoom: 1 };
const ROUTER = { x: 700, y: 264 };
const OTHER = { x: 956, y: 392 };
/** Empty ground to the right of the library panel. */
const EMPTY = { x: 400, y: 600 };
/** The route router -> other runs (2,1) -> (4,1) in tiles; its midpoint, tile (3,1), is here. */
const MID = { x: 828, y: 328 };

const connector = (extra: object = {}) => ({
  id: "link-1",
  from: { nodeId: "router-1" },
  to: { nodeId: "gone-1" },
  waypoints: [],
  style: "solid",
  flow: "none",
  ...extra,
});

async function loadDiagram(page: Page, connectors: object[] = [], zoom = 1) {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);
  await page.evaluate((json) => window.__schloopy!.load(json), { ...fixture, connectors, view: { ...view, zoom } });
}

const canvas = (page: Page) => page.getByTestId("canvas");
const paths = (page: Page) => page.locator("[data-connector-id]");
const segments = async (page: Page, id = "link-1") =>
  ((await page.locator(`[data-connector-id='${id}']`).getAttribute("d")) ?? "").match(/[QL]/g)?.length ?? 0;
const connectorCount = (page: Page) => page.evaluate(() => window.__schloopy!.getDiagram().connectors.length);
const waypoints = (page: Page) => page.evaluate(() => window.__schloopy!.getDiagram().connectors[0]?.waypoints);

async function at(page: Page, p: { x: number; y: number }) {
  const box = (await canvas(page).boundingBox())!;
  return { x: box.x + p.x, y: box.y + p.y };
}

/** Press on `from`, drag to `to` and (unless told not to) release. */
async function connect(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, release = true) {
  const a = await at(page, from);
  const b = await at(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  if (release) await page.mouse.up();
}

test.describe("connect tool", () => {
  test.beforeEach(async ({ page }) => {
    await loadDiagram(page);
    await page.keyboard.press("c");
  });

  test("dragging from one node to another adds one connector, selects it and undoes in one step", async ({ page }) => {
    await connect(page, ROUTER, OTHER);
    await expect(paths(page)).toHaveCount(1);
    expect(await connectorCount(page)).toBe(1);
    await expect(page.getByTestId("connector-selection")).toHaveCount(1);
    const line = paths(page).first();
    await expect(line).toHaveCSS("stroke-width", "1.5px");
    await expect(line).toHaveAttribute("marker-end", "url(#connector-arrow)");
    expect(await segments(page, (await line.getAttribute("data-connector-id"))!)).toBe(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(paths(page)).toHaveCount(0);
  });

  test("shows a dashed preview while dragging, snapped to the route over a node", async ({ page }) => {
    await connect(page, ROUTER, EMPTY, false);
    const preview = page.getByTestId("connect-preview");
    await expect(preview).toHaveCount(1);
    await expect(preview).toHaveAttribute("data-target", "");
    await expect(preview.locator("path")).toHaveCSS("stroke-dasharray", /6/);
    const b = await at(page, OTHER);
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await expect(preview).toHaveAttribute("data-target", "gone-1");
    await page.mouse.up();
    await expect(preview).toHaveCount(0);
  });

  test("releasing on empty canvas, on the source, or after Escape adds nothing", async ({ page }) => {
    await connect(page, ROUTER, EMPTY);
    await connect(page, ROUTER, { x: ROUTER.x + 20, y: ROUTER.y + 5 });
    await connect(page, ROUTER, OTHER, false);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(paths(page)).toHaveCount(0);
    expect(await connectorCount(page)).toBe(0);
    expect(await page.evaluate(() => window.__schloopy!.getDiagram().nodes.length)).toBe(2);
  });
});

test("deleting a node removes its connector", async ({ page }) => {
  await loadDiagram(page, [connector()]);
  await expect(paths(page)).toHaveCount(1);
  const p = await at(page, ROUTER);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.press("Delete");
  await expect(paths(page)).toHaveCount(0);
  expect(await connectorCount(page)).toBe(0);
});

test("the connector ends at the footprint side midpoint and is drawn below the nodes", async ({ page }) => {
  await loadDiagram(page, [connector()]);
  // Tiles (2,1) -> (4,1) on screen are (64,96) -> (192,160).
  await expect(paths(page).first()).toHaveAttribute("d", "M 64 96 L 192 160");
  const order = await page.evaluate(() => {
    const layer = document.querySelector(".connector-layer")!;
    const nodes = document.querySelector(".node-layer")!;
    return !!(layer.compareDocumentPosition(nodes) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);
});

test.describe("selecting, waypoints", () => {
  test.beforeEach(async ({ page }) => {
    await loadDiagram(page, [connector()]);
  });

  test("clicking the thin line selects it; shift-click toggles; empty canvas clears", async ({ page }) => {
    const m = await at(page, MID);
    await page.mouse.click(m.x, m.y);
    await expect(page.getByTestId("connector-selection")).toHaveCount(1);
    const e = await at(page, EMPTY);
    await page.mouse.click(e.x, e.y);
    await expect(page.getByTestId("connector-selection")).toHaveCount(0);
    // A few px off the line still hits: the hit path is wider than the stroke.
    await page.mouse.click(m.x + 3, m.y + 2);
    await expect(page.getByTestId("connector-selection")).toHaveCount(1);
    const r = await at(page, ROUTER);
    await page.keyboard.down("Shift");
    await page.mouse.click(r.x, r.y);
    await page.keyboard.up("Shift");
    await expect(page.getByTestId("connector-selection")).toHaveCount(1);
    await expect(page.getByTestId("selection-footprint")).toHaveCount(1);
  });

  test("double-clicking the connector adds a waypoint and the path gains a corner; Undo removes it", async ({ page }) => {
    expect(await segments(page)).toBe(1);
    const m = await at(page, MID);
    await page.mouse.dblclick(m.x, m.y);
    expect(await waypoints(page)).toEqual([{ x: 3, y: 1 }]);
    expect(await segments(page)).toBeGreaterThan(1);
    await expect(page.locator("[data-connector-id]").first()).toHaveAttribute("d", /Q/);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await waypoints(page)).toEqual([]);
    expect(await segments(page)).toBe(1);
  });

  test("handles show only when selected; dragging one moves the waypoint in one undo step", async ({ page }) => {
    const m = await at(page, MID);
    await page.mouse.dblclick(m.x, m.y);
    const handle = page.getByRole("button", { name: "Waypoint 1" });
    await expect(handle).toBeVisible();
    const e = await at(page, EMPTY);
    await page.mouse.click(e.x, e.y);
    await expect(handle).toHaveCount(0);
    await page.mouse.click(m.x - 20, m.y - 10);
    await expect(handle).toBeVisible();

    const box = (await handle.boundingBox())!;
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // Two tiles along +y is (-128, +64) on screen.
    await page.mouse.move(from.x - 64, from.y + 32, { steps: 4 });
    await page.mouse.move(from.x - 128, from.y + 64, { steps: 4 });
    await page.mouse.up();
    expect(await waypoints(page)).toEqual([{ x: 3, y: 3 }]);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await waypoints(page)).toEqual([{ x: 3, y: 1 }]);
  });

  test("Delete with a handle focused removes the waypoint, not the connector", async ({ page }) => {
    const m = await at(page, MID);
    await page.mouse.dblclick(m.x, m.y);
    const handle = page.getByRole("button", { name: "Waypoint 1" });
    await handle.focus();
    await page.keyboard.press("Delete");
    expect(await waypoints(page)).toEqual([]);
    expect(await connectorCount(page)).toBe(1);
    await expect(handle).toHaveCount(0);
    await expect(paths(page)).toHaveCount(1);
  });

  test("a handle keeps a hit target of at least 12 px at zoom 0.5 and 2", async ({ page }) => {
    for (const zoom of [0.5, 2]) {
      await loadDiagram(page, [connector({ waypoints: [{ x: 3, y: 1 }] })], zoom);
      // Click the first leg, world (2.5, 1): screen (96, 112) before pan and zoom.
      const p = await at(page, { x: view.panX + 96 * zoom, y: view.panY + 112 * zoom });
      await page.mouse.click(p.x, p.y);
      const box = (await page.getByRole("button", { name: "Waypoint 1" }).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(12);
      expect(box.height).toBeGreaterThanOrEqual(12);
    }
  });
});

test.describe("styling and flow", () => {
  test("dashed shows a 6 5 dash pattern; the arrowhead is at the source for backward flow", async ({ page }) => {
    await loadDiagram(page, [connector({ style: "dashed", flow: "backward" })]);
    const line = paths(page).first();
    await expect(line).toHaveCSS("stroke-dasharray", "6px, 5px");
    await expect(line).toHaveAttribute("marker-start", "url(#connector-arrow)");
    await expect(line).not.toHaveAttribute("marker-end", /./);
  });

  test("flow animates only in view mode: 1.2s linear loop, with a dash pattern even when solid", async ({ page }) => {
    await loadDiagram(page, [connector({ flow: "forward" })]);
    const line = paths(page).first();
    await expect(line).toHaveCSS("animation-name", "none");
    await page.evaluate(() => window.__schloopy!.setMode("view"));
    await expect(line).toHaveClass(/flow-forward/);
    await expect(line).toHaveCSS("animation-name", "connector-flow-forward");
    await expect(line).toHaveCSS("animation-duration", "1.2s");
    await expect(line).toHaveCSS("animation-timing-function", "linear");
    await expect(line).toHaveCSS("animation-iteration-count", "infinite");
    await expect(line).toHaveCSS("stroke-dasharray", "6px, 5px");
    // No connector takes the pointer in view mode.
    await expect(page.locator("[data-connector-hit]")).toHaveCount(0);
  });

  test("backward flow runs the other way", async ({ page }) => {
    await loadDiagram(page, [connector({ flow: "backward" })]);
    await page.evaluate(() => window.__schloopy!.setMode("view"));
    await expect(paths(page).first()).toHaveCSS("animation-name", "connector-flow-backward");
  });

  test("reduced motion holds the flow still", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await loadDiagram(page, [connector({ flow: "forward" })]);
    await page.evaluate(() => window.__schloopy!.setMode("view"));
    const line = paths(page).first();
    await expect(line).toHaveClass(/flow-forward/);
    await expect(line).toHaveCSS("animation-name", "none");
    await expect(line).toHaveCSS("stroke-dasharray", "none");
  });

  test("a label sits on a ground backing at the route midpoint", async ({ page }) => {
    await loadDiagram(page, [connector({ label: "HTTPS" })]);
    const label = page.locator(".connector__label");
    await expect(label).toHaveText("HTTPS");
    await expect(label).toHaveCSS("font-size", "13px");
    await expect(label).toHaveCSS("font-family", /IBM Plex Sans Condensed/);
    const labelBg = await label.evaluate((el) => getComputedStyle(el).backgroundColor);
    const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(labelBg).toBe(ground);
  });
});
