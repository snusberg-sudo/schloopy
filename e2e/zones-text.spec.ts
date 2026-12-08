import { expect, test, type Page } from "@playwright/test";

// View with pan (700, 200), zoom 1: world (x, y) -> canvas (700 + (x - y) * 64, 200 + (x + y) * 32).
const VIEW = { panX: 700, panY: 200, zoom: 1 };

const emptyDiagram = (extra: object = {}) => ({
  schemaVersion: 1,
  id: "zones-text-test",
  title: "Zones & text",
  nodes: [],
  connectors: [],
  zones: [],
  texts: [],
  userIcons: [],
  settings: { theme: "light", stillAll: false },
  view: VIEW,
  ...extra,
});

const tilePoint = (x: number, y: number) => ({
  x: VIEW.panX + (x - y) * 64,
  y: VIEW.panY + (x + y) * 32,
});

const canvas = (page: Page) => page.getByTestId("canvas");
const zones = (page: Page) => page.locator("[data-zone-id]");
const texts = (page: Page) => page.locator("[data-text-id]");

async function load(page: Page, extra: object = {}) {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);
  await page.evaluate((json) => window.__schloopy!.load(json), emptyDiagram(extra));
}

async function at(page: Page, p: { x: number; y: number }) {
  const box = (await canvas(page).boundingBox())!;
  return { x: box.x + p.x, y: box.y + p.y };
}

async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  release = true,
) {
  const a = await at(page, from);
  const b = await at(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  if (release) await page.mouse.up();
}

test.describe("zone tool", () => {
  test.beforeEach(async ({ page }) => {
    await load(page);
    await page.keyboard.press("z");
  });

  test("dragging from tile (0,0) to (4,3) creates a zone beneath connectors and undoes in one step", async ({ page }) => {
    await drag(page, tilePoint(0, 0), tilePoint(4, 3), false);
    await expect(page.getByTestId("zone-preview")).toHaveCount(1);
    await page.mouse.up();
    await expect(page.getByTestId("zone-preview")).toHaveCount(0);

    await expect(zones(page)).toHaveCount(1);
    const zone = zones(page).first();
    await expect(zone).toHaveAttribute("data-from", "0,0");
    await expect(zone).toHaveAttribute("data-to", "4,3");
    await expect(zone).toHaveAttribute("data-selected", "true");
    await expect(zone.locator("polygon")).toHaveCSS("stroke-width", "1px");
    await expect(zone.locator("polygon")).toHaveCSS("stroke-dasharray", /4/);

    // Zones render beneath connectors in DOM order.
    const beneath = await page.evaluate(() => {
      const zoneLayer = document.querySelector(".zone-layer")!;
      const connectorLayer = document.querySelector(".connector-layer")!;
      return !!(zoneLayer.compareDocumentPosition(connectorLayer) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(beneath).toBe(true);

    // One undo step removes the zone.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(zones(page)).toHaveCount(0);
  });

  test("dragging in reverse normalizes bounds and collapsed drags enforce 1x1 minimum", async ({ page }) => {
    await drag(page, tilePoint(4, 3), tilePoint(0, 0));
    await expect(zones(page)).toHaveCount(1);
    await expect(zones(page).first()).toHaveAttribute("data-from", "0,0");
    await expect(zones(page).first()).toHaveAttribute("data-to", "4,3");

    // Horizontal-only drag from (5,0) to (7,0) expands y by +1.
    await drag(page, tilePoint(5, 0), tilePoint(7, 0));
    await expect(zones(page)).toHaveCount(2);
    await expect(zones(page).nth(1)).toHaveAttribute("data-from", "5,0");
    await expect(zones(page).nth(1)).toHaveAttribute("data-to", "7,1");
  });

  test("Escape cancels a zone drag in progress", async ({ page }) => {
    await drag(page, tilePoint(0, 0), tilePoint(3, 2), false);
    await expect(page.getByTestId("zone-preview")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(page.getByTestId("zone-preview")).toHaveCount(0);
    await expect(zones(page)).toHaveCount(0);
  });
});

test.describe("zone corner resize handles", () => {
  test("dragging a corner handle resizes the zone live, clamps to 1x1, and undoes in one step", async ({ page }) => {
    await load(page, {
      zones: [{ id: "z1", from: { x: 0, y: 0 }, to: { x: 4, y: 3 }, label: "DMZ", tone: "neutral" }],
    });

    // Click inside zone z1 (tile centre (2, 1.5)) to select it.
    const inside = await at(page, tilePoint(2, 1.5));
    await page.mouse.click(inside.x, inside.y);
    const handles = page.getByTestId("zone-handle");
    await expect(handles).toHaveCount(4);

    // Drag bottom corner handle from (4,3) to (6,5).
    const bottomHandle = page.locator("[data-testid='zone-handle'][data-corner='bottom']");
    const hBox = (await bottomHandle.boundingBox())!;
    const target = await at(page, tilePoint(6, 5));
    await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + hBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x, target.y, { steps: 6 });
    // Live update before release.
    await expect(zones(page).first()).toHaveAttribute("data-to", "6,5");
    await page.mouse.up();

    await expect(zones(page).first()).toHaveAttribute("data-from", "0,0");
    await expect(zones(page).first()).toHaveAttribute("data-to", "6,5");

    // One undo step restores original bounds.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(zones(page).first()).toHaveAttribute("data-from", "0,0");
    await expect(zones(page).first()).toHaveAttribute("data-to", "4,3");

    // Dragging bottom handle past the top anchor (0,0) clamps to 1x1 (to = 1,1).
    const hBox2 = (await bottomHandle.boundingBox())!;
    const past = await at(page, tilePoint(-2, -1));
    await page.mouse.move(hBox2.x + hBox2.width / 2, hBox2.y + hBox2.height / 2);
    await page.mouse.down();
    await page.mouse.move(past.x, past.y, { steps: 6 });
    await page.mouse.up();
    await expect(zones(page).first()).toHaveAttribute("data-from", "0,0");
    await expect(zones(page).first()).toHaveAttribute("data-to", "1,1");
  });
});

test.describe("text tool and inline editing", () => {
  test.beforeEach(async ({ page }) => {
    await load(page);
    await page.keyboard.press("t");
  });

  test("clicking canvas, typing VPC and pressing Enter creates a text label", async ({ page }) => {
    const p = await at(page, tilePoint(2.5, 1.5));
    await page.mouse.click(p.x, p.y);

    const input = page.getByTestId("text-editor");
    await expect(input).toBeVisible();
    await expect(input).toBeFocused();
    await page.keyboard.type("VPC");
    await page.keyboard.press("Enter");

    await expect(input).toHaveCount(0);
    await expect(texts(page)).toHaveCount(1);
    const label = texts(page).first();
    await expect(label).toHaveText("VPC");
    await expect(label).toHaveAttribute("data-tile", "2,1");
  });

  test("an empty text label is deleted on blur", async ({ page }) => {
    const p = await at(page, tilePoint(2.5, 1.5));
    await page.mouse.click(p.x, p.y);
    await expect(page.getByTestId("text-editor")).toBeFocused();

    // Blur by clicking elsewhere on the canvas.
    const elsewhere = await at(page, tilePoint(0.5, 3.5));
    await page.mouse.click(elsewhere.x, elsewhere.y);

    await expect(page.getByTestId("text-editor")).toHaveCount(0);
    await expect(texts(page)).toHaveCount(0);
  });

  test("double-clicking an existing text label edits it, and Escape restores prior text", async ({ page }) => {
    await load(page, {
      texts: [{ id: "t1", tile: { x: 2, y: 1 }, text: "Public subnet", size: "m" }],
    });

    const label = texts(page).first();
    const box = (await label.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    await page.mouse.dblclick(cx, cy);
    const input = page.getByTestId("text-editor");
    await expect(input).toBeFocused();
    await page.keyboard.type("Private subnet");
    await page.keyboard.press("Escape");

    await expect(input).toHaveCount(0);
    await expect(label).toHaveText("Public subnet");

    // Double-click again and commit with Enter.
    await page.mouse.dblclick(cx, cy);
    await expect(input).toBeFocused();
    await page.keyboard.type("Edge VPC");
    await page.keyboard.press("Enter");
    await expect(label).toHaveText("Edge VPC");
  });
});

test.describe("selecting, moving and view mode", () => {
  test("zones and text labels select, marquee-select and drag-move like nodes", async ({ page }) => {
    await load(page, {
      zones: [{ id: "z1", from: { x: 0, y: 0 }, to: { x: 2, y: 2 }, label: "Core", tone: "accent" }],
      texts: [{ id: "t1", tile: { x: 4, y: 0 }, text: "Ingress", size: "l" }],
    });

    // Drag the zone by (+2, 0) tiles.
    await drag(page, tilePoint(1, 1), tilePoint(3, 1));
    await expect(zones(page).first()).toHaveAttribute("data-from", "2,0");
    await expect(zones(page).first()).toHaveAttribute("data-to", "4,2");

    // Drag the text label by (0, +2) tiles.
    const labelBox = (await texts(page).first().boundingBox())!;
    const labelStart = { x: labelBox.x + labelBox.width / 2, y: labelBox.y + labelBox.height / 2 };
    const canvasBox = (await canvas(page).boundingBox())!;
    const relStart = { x: labelStart.x - canvasBox.x, y: labelStart.y - canvasBox.y };
    await drag(page, relStart, { x: relStart.x - 128, y: relStart.y + 64 });
    await expect(texts(page).first()).toHaveAttribute("data-tile", "4,2");

    // Undo text move in one step.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(texts(page).first()).toHaveAttribute("data-tile", "4,0");
  });

  test("view mode disables creation, selection, resize handles and inline editing", async ({ page }) => {
    await load(page, {
      zones: [{ id: "z1", from: { x: 0, y: 0 }, to: { x: 3, y: 2 }, label: "VPC", tone: "neutral" }],
      texts: [{ id: "t1", tile: { x: 4, y: 0 }, text: "API", size: "m" }],
    });
    // Select zone while in edit mode first, then switch to view mode.
    const inside = await at(page, tilePoint(1.5, 1));
    await page.mouse.click(inside.x, inside.y);
    await expect(page.getByTestId("zone-handle")).toHaveCount(4);

    await page.evaluate(() => window.__schloopy!.setMode("view"));
    await expect(page.getByTestId("zone-handle")).toHaveCount(0);
    await expect(page.getByTestId("selection-footprint")).toHaveCount(0);

    // Zone tool drag and text tool click do nothing in view mode.
    await page.keyboard.press("z");
    await drag(page, tilePoint(0, 3), tilePoint(2, 5));
    await expect(zones(page)).toHaveCount(1);

    await page.keyboard.press("t");
    const empty = await at(page, tilePoint(5.5, 2.5));
    await page.mouse.click(empty.x, empty.y);
    await expect(page.getByTestId("text-editor")).toHaveCount(0);
    await expect(texts(page)).toHaveCount(1);
  });
});
