import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/two-nodes.schloopy.json", import.meta.url), "utf8"));
// With this pan the router (tile 0,0) is centred at canvas (700, 264).
const loaded = { ...fixture, view: { panX: 700, panY: 200, zoom: 1 } };
const ROUTER = { x: 700, y: 264 };

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);
  await page.evaluate((json) => window.__schloopy!.load(json), loaded);
});

const node = (page: Page, id: string) => page.locator(`[data-node-id='${id}']`);
const nodeCount = (page: Page) => page.evaluate(() => window.__schloopy!.getDiagram().nodes.length);

async function selectRouter(page: Page) {
  const box = (await page.getByTestId("canvas").boundingBox())!;
  await page.mouse.click(box.x + ROUTER.x, box.y + ROUTER.y);
  await expect(node(page, "router-1")).toHaveAttribute("data-selected", "true");
}

test("Delete removes the selected node and Cmd/Ctrl+Z brings it back", async ({ page }) => {
  await selectRouter(page);
  await page.keyboard.press("Delete");
  await expect(node(page, "router-1")).toHaveCount(0);
  expect(await nodeCount(page)).toBe(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(node(page, "router-1")).toHaveCount(1);
});

test("Cmd/Ctrl+D copies the node at +2,+2 and selects the copy", async ({ page }) => {
  await selectRouter(page);
  await page.keyboard.press("ControlOrMeta+d");
  await expect(page.locator("[data-node-id]")).toHaveCount(3);
  const copy = page.locator("[data-node-id][data-selected='true']");
  await expect(copy).toHaveCount(1);
  await expect(copy).toHaveAttribute("data-tile", "2,2");
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "0,0");
});

test("ArrowRight nudges the selection one tile in x", async ({ page }) => {
  await selectRouter(page);
  await page.keyboard.press("ArrowRight");
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "1,0");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(node(page, "router-1")).toHaveAttribute("data-tile", "0,0");
});

test("Escape deselects", async ({ page }) => {
  await selectRouter(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-node-id][data-selected='true']")).toHaveCount(0);
});
