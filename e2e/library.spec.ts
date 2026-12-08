import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);
});

const item = (page: Page, id: string) => page.locator(`.library-item[data-icon-id="${id}"]`);
const nodes = (page: Page) => page.locator("[data-node-id]");
const canvas = (page: Page) => page.getByTestId("canvas");

test("typing rack keeps the cabinet and hides the router", async ({ page }) => {
  await page.getByPlaceholder("Search icons").fill("rack");
  await expect(item(page, "hairline/cabinet")).toBeVisible();
  await expect(item(page, "hairline/router")).toHaveCount(0);
});

test("an empty search says what to do", async ({ page }) => {
  await page.getByPlaceholder("Search icons").fill("zzzz");
  await expect(page.getByText("No icons match “zzzz”. Try a shorter word.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hairline" })).toHaveCount(0);
});

test("thumbnails mount a figure only while visible", async ({ page }) => {
  // Riffle is first in the list; Stack is the last Hairline icon, far below the fold.
  await expect(item(page, "hairline/riffle").locator("svg").first()).toBeAttached();
  await expect(item(page, "hairline/stack").locator("svg")).toHaveCount(0);
  await item(page, "hairline/stack").scrollIntoViewIfNeeded();
  await expect(item(page, "hairline/stack").locator("svg").first()).toBeAttached();
  await expect(item(page, "hairline/riffle").locator("svg")).toHaveCount(0);
});

test("dragging an icon onto the canvas adds a node; a second on the same spot adds none", async ({ page }) => {
  const target = { x: 640, y: 400 };
  await item(page, "hairline/router").dragTo(canvas(page), { targetPosition: target });
  await expect(nodes(page)).toHaveCount(1);
  await item(page, "hairline/router").dragTo(canvas(page), { targetPosition: target });
  await expect(nodes(page)).toHaveCount(1);
});

test("a drop lands the footprint's centre under the pointer", async ({ page }) => {
  // Pointer at screen (627, 416) is world (11.40, 1.60); minus half the 2x2 footprint is (10.40, 0.60),
  // which rounds to tile (10, 1): its centre is within half a tile of the pointer (flooring gave (10, 0)).
  await item(page, "hairline/router").dragTo(canvas(page), { targetPosition: { x: 627, y: 416 } });
  await expect(nodes(page)).toHaveCount(1);
  expect(await page.evaluate(() => window.__schloopy!.getDiagram().nodes[0]!.tile)).toEqual({ x: 10, y: 1 });
});

test("the drop ghost is accent over free ground and danger over a node, and goes after the drop", async ({ page }) => {
  const ghost = page.getByTestId("drop-ghost");
  await item(page, "hairline/router").dragTo(canvas(page), { targetPosition: { x: 640, y: 400 } });
  await expect(nodes(page)).toHaveCount(1);
  await expect(ghost).toHaveCount(0);

  // Hover without dropping: begin a drag by hand and hold over the occupied tiles.
  const box = (await canvas(page).boundingBox())!;
  const source = (await item(page, "hairline/router").boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 640, box.y + 400, { steps: 8 });
  await expect(ghost).toHaveAttribute("data-ok", "false");
  await page.mouse.move(box.x + 900, box.y + 600, { steps: 8 });
  await expect(ghost).toHaveAttribute("data-ok", "true");
  await page.mouse.up();
  await expect(ghost).toHaveCount(0);
});

test("double-click and Enter add at the free tile nearest the centre; Space does too", async ({ page }) => {
  await item(page, "hairline/router").dblclick();
  await expect(nodes(page)).toHaveCount(1);
  await item(page, "hairline/router").focus();
  await page.keyboard.press("Enter");
  await expect(nodes(page)).toHaveCount(2);
  await page.keyboard.press("Space");
  await expect(nodes(page)).toHaveCount(3);
  const tiles = await page.evaluate(() => window.__schloopy!.getDiagram().nodes.map((n) => `${n.tile.x},${n.tile.y}`));
  expect(new Set(tiles).size).toBe(3);
  // Space on an item activates it; it does not start a pan.
  await expect(page.getByTestId("world")).toHaveAttribute("data-pan", "0,0");
  await expect(canvas(page)).not.toHaveAttribute("data-cursor", "grab");
});
