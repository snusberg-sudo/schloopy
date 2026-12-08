import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/two-nodes.schloopy.json", import.meta.url), "utf8"));
// With this pan the router (tile 0,0) is centred at canvas (700, 264) and gone-1 (tile 4,0) at (956, 392).
const VIEW = { panX: 700, panY: 200, zoom: 1 };
const ROUTER = { x: 700, y: 264 };
const EMPTY = { x: 400, y: 600 };

function diagram(extra: object = {}) {
  return {
    ...fixture,
    nodes: [
      { ...fixture.nodes[0], description: "Primary ingress router", play: true },
      { ...fixture.nodes[1], description: "Fallback node" },
    ],
    connectors: [
      {
        id: "link-1",
        from: { nodeId: "router-1" },
        to: { nodeId: "gone-1" },
        waypoints: [],
        style: "solid",
        flow: "forward",
      },
    ],
    zones: [{ id: "zone-1", from: { x: 0, y: 3 }, to: { x: 3, y: 5 }, label: "DMZ", tone: "neutral" }],
    texts: [{ id: "text-1", tile: { x: 2, y: 2 }, text: "Ingress", size: "m" }],
    settings: { theme: "light", stillAll: false },
    view: VIEW,
    ...extra,
  };
}

async function load(page: Page, extra: object = {}) {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);
  await page.evaluate((json) => window.__schloopy!.load(json), diagram(extra));
}

async function clickCanvas(page: Page, p: { x: number; y: number }) {
  const box = (await page.getByTestId("canvas").boundingBox())!;
  await page.mouse.click(box.x + p.x, box.y + p.y);
}

test.describe("Inspector editing and undo", () => {
  test("selecting a node and editing its label updates the canvas and undoes in one step", async ({ page }) => {
    await load(page);
    await clickCanvas(page, ROUTER);

    const inspector = page.getByRole("complementary", { name: "Inspector" });
    await expect(inspector).toBeVisible();

    const labelInput = inspector.getByLabel("Label");
    await expect(labelInput).toHaveValue("Edge router");
    await labelInput.fill("Core gateway");
    await labelInput.press("Enter");

    await expect(page.locator("[data-node-id='router-1'] .node__label")).toHaveText("Core gateway");

    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator("[data-node-id='router-1'] .node__label")).toHaveText("Edge router");
  });

  test("typing Delete, Backspace, arrows and Cmd/Ctrl+A in Inspector fields never deletes, moves or selects canvas nodes", async ({
    page,
  }) => {
    await load(page);
    await clickCanvas(page, ROUTER);

    const inspector = page.getByRole("complementary", { name: "Inspector" });
    const labelInput = inspector.getByLabel("Label");
    await labelInput.click();
    await page.keyboard.press("ControlOrMeta+a");
    // Only the single node stays selected (Cmd/Ctrl+A did not select all canvas items).
    await expect(page.locator("[data-node-id][data-selected='true']")).toHaveCount(1);
    await page.keyboard.press("Backspace");
    await expect(page.locator("[data-node-id='router-1']")).toHaveCount(1);
    await page.keyboard.type("API");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Delete");
    await expect(page.locator("[data-node-id='router-1']")).toHaveAttribute("data-tile", "0,0");

    // Same isolation inside the Description textarea.
    const descInput = inspector.getByLabel("Description");
    await descInput.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.keyboard.type("Handles TLS");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Backspace");
    await expect(page.locator("[data-node-id='router-1']")).toHaveCount(1);
    await expect(page.locator("[data-node-id='router-1']")).toHaveAttribute("data-tile", "0,0");
    await expect(page.locator("[data-node-id][data-selected='true']")).toHaveCount(1);
  });

  test("Inspector edits intensity slider (one undo on release), play toggle, connector, zone and text properties", async ({
    page,
  }) => {
    await load(page);
    await clickCanvas(page, ROUTER);
    const inspector = page.getByRole("complementary", { name: "Inspector" });

    // Intensity slider drag commits one undo step on release.
    const slider = inspector.getByLabel("Intensity");
    // Wait for the Inspector slide-in transition to settle before reading coordinates.
    await slider.hover();
    const box = (await slider.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 3 });
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2, { steps: 3 });
    await page.mouse.up();

    const intensityAfter = await page.evaluate(() => window.__schloopy!.getDiagram().nodes[0]!.intensity);
    expect(intensityAfter).toBeGreaterThan(0.5);
    await page.keyboard.press("ControlOrMeta+z");
    const intensityReverted = await page.evaluate(() => window.__schloopy!.getDiagram().nodes[0]!.intensity);
    expect(intensityReverted).toBe(0.5);

    // Play toggle
    const playSwitch = inspector.getByRole("switch", { name: "Play" });
    await expect(playSwitch).toHaveAttribute("aria-checked", "true");
    await playSwitch.click();
    await expect(playSwitch).toHaveAttribute("aria-checked", "false");

    // Select connector via its midpoint (828, 328).
    await clickCanvas(page, { x: 828, y: 328 });
    await inspector.getByRole("button", { name: "Dashed" }).click();
    await expect(page.locator("[data-connector-id='link-1']")).toHaveAttribute("data-style", "dashed");
    await inspector.getByRole("button", { name: "Backward" }).click();
    await expect(page.locator("[data-connector-id='link-1']")).toHaveAttribute("marker-start", "url(#connector-arrow)");
    const connLabel = inspector.getByLabel("Label");
    await connLabel.fill("gRPC");
    await connLabel.press("Enter");
    await expect(page.locator(".connector__label")).toHaveText("gRPC");

    // Select zone at tile (1.5, 4) -> screen (700 + (1.5 - 4)*64, 200 + (1.5 + 4)*32) = (540, 376).
    await clickCanvas(page, { x: 540, y: 376 });
    await inspector.getByRole("button", { name: "Accent" }).click();
    await expect(page.locator("[data-zone-id='zone-1']")).toHaveAttribute("data-tone", "accent");

    // Select text label by clicking its element.
    const textBox = (await page.locator("[data-text-id='text-1']").boundingBox())!;
    await page.mouse.click(textBox.x + textBox.width / 2, textBox.y + textBox.height / 2);
    await inspector.getByRole("button", { name: "Large" }).click();
    await expect(page.locator("[data-text-id='text-1']")).toHaveAttribute("data-size", "l");
  });
});

test.describe("View mode, panel slide-out, connector flow and NodePopover", () => {
  test("toggling View hides panels, shrinks toolbar, activates figures and flows, and opens NodePopover on node click", async ({
    page,
  }) => {
    await load(page, {
      connectors: [
        {
          id: "link-fwd",
          from: { nodeId: "router-1" },
          to: { nodeId: "gone-1" },
          waypoints: [],
          style: "solid",
          flow: "forward",
        },
        {
          id: "link-bwd",
          from: { nodeId: "gone-1" },
          to: { nodeId: "router-1" },
          waypoints: [{ x: 2, y: 2 }],
          style: "solid",
          flow: "backward",
        },
      ],
    });

    // Select a node in Edit mode so both Library and Inspector are visible.
    await clickCanvas(page, ROUTER);
    const library = page.locator(".library-panel");
    const inspector = page.locator(".inspector");
    await expect(library).toBeVisible();
    await expect(inspector).toBeVisible();

    // Switch to View mode via the real toolbar toggle.
    const toolbar = page.getByRole("toolbar", { name: "Diagram toolbar" });
    await toolbar.getByRole("button", { name: "View" }).click();

    // Panels slide out and become hidden.
    await expect(library).toHaveAttribute("data-hidden", "true");
    await expect(inspector).toHaveAttribute("data-hidden", "true");
    await expect(library).toBeHidden();
    await expect(inspector).toBeHidden();

    // Toolbar shrinks to read-only title, Edit|View toggle, and Theme menu.
    await expect(toolbar.getByTestId("toolbar-title")).toHaveText("Two nodes");
    await expect(toolbar.getByLabel("Diagram title")).toHaveCount(0);
    await expect(toolbar.getByRole("button", { name: "Select" })).toHaveCount(0);
    await expect(toolbar.getByRole("button", { name: "Undo" })).toHaveCount(0);
    await expect(toolbar.getByRole("button", { name: "File" })).toHaveCount(0);
    await expect(toolbar.getByRole("button", { name: "Theme" })).toBeVisible();

    // Figure host takes pointer events and flow paths exist.
    const host = page.locator("[data-node-id='router-1'] [data-figure-host]");
    await expect(host).toHaveCSS("pointer-events", "auto");
    await expect(page.locator(".connector.flow-forward")).toHaveCount(1);
    await expect(page.locator(".connector.flow-backward")).toHaveCount(1);

    // Clicking the router node opens NodePopover with its label, description, and live readout.
    await clickCanvas(page, ROUTER);
    const popover = page.getByTestId("node-popover");
    await expect(popover).toBeVisible();
    await expect(popover).toContainText("Edge router");
    await expect(popover).toContainText("Primary ingress router");
    await expect(popover.getByTestId("node-popover-readout")).toContainText(/.+/);

    // Clicking empty canvas closes the popover.
    await clickCanvas(page, EMPTY);
    await expect(popover).toHaveCount(0);

    // Open again and press Escape to close.
    await clickCanvas(page, ROUTER);
    await expect(popover).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);

    // Open again, then switch back to Edit mode: popover closes and Library returns.
    await clickCanvas(page, ROUTER);
    await expect(popover).toBeVisible();
    await toolbar.getByRole("button", { name: "Edit" }).click();
    await expect(popover).toHaveCount(0);
    await expect(library).toBeVisible();
  });
});

test.describe("Toolbar theme, Still all, title and zoom controls", () => {
  test("toggling theme to dark resolves --ground to rgb(8, 9, 10)", async ({ page }) => {
    await load(page);
    const toolbar = page.getByRole("toolbar", { name: "Diagram toolbar" });

    await toolbar.getByRole("button", { name: "Theme" }).click();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(8, 9, 10)");

    await toolbar.getByRole("button", { name: "Theme" }).click();
    await page.getByRole("menuitemradio", { name: "Light" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  });

  test("Still all toggle is undoable, title edits commit on Enter, and zoom controls step and reset", async ({
    page,
  }) => {
    await load(page);
    const toolbar = page.getByRole("toolbar", { name: "Diagram toolbar" });

    // Title edit + undo
    const titleInput = toolbar.getByLabel("Diagram title");
    await titleInput.fill("Edge topology");
    await titleInput.press("Enter");
    expect(await page.evaluate(() => window.__schloopy!.getDiagram().title)).toBe("Edge topology");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(titleInput).toHaveValue("Two nodes");

    // Still all toggle + undo
    const stillAllBtn = toolbar.getByRole("button", { name: "Still all" });
    await expect(stillAllBtn).toHaveAttribute("aria-pressed", "false");
    await stillAllBtn.click();
    await expect(stillAllBtn).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => window.__schloopy!.getDiagram().settings.stillAll)).toBe(true);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(stillAllBtn).toHaveAttribute("aria-pressed", "false");

    // Zoom controls
    const zoomReset = page.getByRole("button", { name: "Reset zoom" });
    await expect(zoomReset).toHaveText("100%");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(zoomReset).not.toHaveText("100%");
    await zoomReset.click();
    await expect(zoomReset).toHaveText("100%");
    await page.getByRole("button", { name: "Zoom out" }).click();
    await expect(zoomReset).not.toHaveText("100%");
    await zoomReset.click();
    await expect(zoomReset).toHaveText("100%");
  });
});
