import { expect, test, type Page } from "@playwright/test";

const world = (page: Page) => page.getByTestId("world");

async function readPan(page: Page): Promise<{ x: number; y: number }> {
  const [x, y] = ((await world(page).getAttribute("data-pan")) ?? "").split(",").map(Number);
  return { x, y };
}

async function centre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId("canvas").boundingBox();
  if (!box) throw new Error("canvas has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("canvas")).toBeVisible();
});

test("starts at zoom 1 with no pan", async ({ page }) => {
  await expect(world(page)).toHaveAttribute("data-zoom", "1");
  await expect(world(page)).toHaveAttribute("data-pan", "0,0");
});

test("wheel up over the canvas zooms in; wheel down zooms out", async ({ page }) => {
  const c = await centre(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => Number(await world(page).getAttribute("data-zoom"))).toBeGreaterThan(1);
  const zoomedIn = Number(await world(page).getAttribute("data-zoom"));
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => Number(await world(page).getAttribute("data-zoom"))).toBeLessThan(zoomedIn);
});

test("zooming keeps the point under the cursor fixed", async ({ page }) => {
  const box = (await page.getByTestId("canvas").boundingBox())!;
  const cursor = { x: box.x + 300, y: box.y + 200 };
  await page.mouse.move(cursor.x, cursor.y);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => Number(await world(page).getAttribute("data-zoom"))).toBeGreaterThan(1);
  const zoom = Number(await world(page).getAttribute("data-zoom"));
  const pan = await readPan(page);
  // The canvas point under the cursor was (300, 200) at zoom 1 and pan 0.
  expect(pan.x + 300 * zoom).toBeCloseTo(300, 0);
  expect(pan.y + 200 * zoom).toBeCloseTo(200, 0);
});

test("space+drag pans by the drag distance", async ({ page }) => {
  const c = await centre(page);
  await page.mouse.move(c.x, c.y);
  await page.keyboard.down("Space");
  await page.mouse.down();
  await page.mouse.move(c.x + 80, c.y + 40, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  await expect(world(page)).toHaveAttribute("data-pan", "80,40");
});

test("middle-drag pans", async ({ page }) => {
  const c = await centre(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(c.x - 50, c.y + 25, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await expect(world(page)).toHaveAttribute("data-pan", "-50,25");
});

test("a plain drag does not pan", async ({ page }) => {
  const c = await centre(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 80, c.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(world(page)).toHaveAttribute("data-pan", "0,0");
});

test("the grid pattern follows pan and zoom", async ({ page }) => {
  const pattern = page.locator("[data-testid='grid'] pattern");
  const before = await pattern.getAttribute("width");
  const c = await centre(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => pattern.getAttribute("width")).not.toBe(before);
});
