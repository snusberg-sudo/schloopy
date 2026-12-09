import { readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { loadDiagram } from "../src/core/schema";

const nodes = (page: Page) => page.locator("[data-node-id]");

async function waitForPersistenceReady(page: Page) {
  await page.waitForFunction(() => {
    const lastId = window.localStorage.getItem("schloopy:lastDiagram");
    return window.__schloopy !== undefined && lastId !== null && window.__schloopy.getDiagram().id === lastId;
  });
}

async function importSvgFromLibrary(page: Page, filePath: string) {
  const myIcons = page.getByRole("region", { name: "My icons" });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    myIcons.getByRole("button", { name: "Import SVG" }).click(),
  ]);
  await chooser.setFiles(filePath);
}

test("Review Focus 4: hostile SVG with <script> and onload never executes when imported and placed", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  const hostileSvg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" onload="window.__pwned=1">',
    "  <script>window.__pwned=1;</script>",
    '  <rect x="8" y="8" width="48" height="48" fill="#232327"/>',
    "</svg>",
  ].join("\n");
  const svgPath = testInfo.outputPath("hostile.svg");
  await writeFile(svgPath, hostileSvg, "utf-8");

  await importSvgFromLibrary(page, svgPath);

  const myIcons = page.getByRole("region", { name: "My icons" });
  const iconButton = myIcons.locator(".library-item", { hasText: "hostile" });
  await expect(iconButton).toBeVisible();

  await iconButton.dblclick();
  await expect(nodes(page)).toHaveCount(1);

  const figureImg = nodes(page).first().locator("img");
  await expect(figureImg).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)).toBeUndefined();

  // Switch to View mode too and verify scripts still never execute.
  await page.getByRole("button", { name: "View" }).click();
  await expect(figureImg).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)).toBeUndefined();
});

test("rejects > 1 MB files and PNG renamed .svg with exact error toasts", async ({ page }, testInfo) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  const bigPath = testInfo.outputPath("oversize.svg");
  await writeFile(
    bigPath,
    `<svg xmlns="http://www.w3.org/2000/svg">${" ".repeat(1_200_000)}</svg>`,
    "utf-8",
  );
  await importSvgFromLibrary(page, bigPath);

  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("SVG files must be 1 MB or smaller");
  await alert.getByRole("button", { name: "Dismiss" }).click();

  const pngPath = testInfo.outputPath("fake.svg");
  await writeFile(
    pngPath,
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
  );
  await importSvgFromLibrary(page, pngPath);

  await expect(alert).toBeVisible();
  await expect(alert).toContainText("That file isn't an SVG");

  const myIcons = page.getByRole("region", { name: "My icons" });
  await expect(myIcons.locator(".library-item")).toHaveCount(0);
});

test("imported SVG persists across diagrams and reload, embeds into diagram.userIcons on place, and calibrates in Inspector", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="#232327"/></svg>';
  const svgPath = testInfo.outputPath("cache-node.svg");
  await writeFile(svgPath, svg, "utf-8");

  await importSvgFromLibrary(page, svgPath);

  const myIcons = page.getByRole("region", { name: "My icons" });
  const iconButton = myIcons.locator(".library-item", { hasText: "cache-node" });
  await expect(iconButton).toBeVisible();

  // Place it on diagram 1; verify Inspector shows calibration fields and updates both embedded copy & My icons.
  await iconButton.dblclick();
  await expect(nodes(page)).toHaveCount(1);

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toBeVisible();

  const scaleInput = inspector.getByLabel("Scale");
  await scaleInput.fill("1.25");
  await scaleInput.press("Enter");

  const widthInput = inspector.getByLabel("Footprint width");
  await widthInput.fill("3");
  await widthInput.press("Enter");

  // Save to file and inspect diagram.userIcons directly in the downloaded JSON.
  await page.getByRole("button", { name: "File" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("menuitem", { name: "Save to file" }).click(),
  ]);
  const savedPath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(savedPath);

  const validated = loadDiagram(JSON.parse(await readFile(savedPath, "utf-8")));
  expect(validated.ok).toBe(true);
  if (!validated.ok) return;
  expect(validated.diagram.userIcons).toHaveLength(1);
  expect(validated.diagram.userIcons[0]?.name).toBe("cache-node");
  expect(validated.diagram.userIcons[0]?.calibration.scale).toBe(1.25);
  expect(validated.diagram.userIcons[0]?.footprint).toEqual({ w: 3, h: 2 });
  expect(validated.diagram.nodes[0]?.iconId).toBe(`user/${validated.diagram.userIcons[0]?.id}`);

  // Create a second diagram: "cache-node" must still appear under "My icons".
  await page.getByTestId("diagrams-button").click();
  await page.getByRole("complementary", { name: "Diagrams" }).getByRole("button", { name: "New diagram" }).click();
  await expect(nodes(page)).toHaveCount(0);
  await expect(myIcons.locator(".library-item", { hasText: "cache-node" })).toBeVisible();

  // Reload the page: "cache-node" persists in IndexedDB My icons.
  await page.reload();
  await waitForPersistenceReady(page);
  await expect(myIcons.locator(".library-item", { hasText: "cache-node" })).toBeVisible();
});

test("opening a diagram file with embedded userIcons renders embedded-first and offers Add to My icons", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><polygon points="32,4 60,60 4,60" fill="#232327"/></svg>';
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`;

  const diagram = {
    schemaVersion: 1,
    id: "ext-user-icon-diagram",
    title: "Shared diagram",
    nodes: [
      {
        id: "n1",
        iconId: "user/ext-icon-1",
        tile: { x: 0, y: 0 },
        label: "Triangle svc",
        intensity: 0.5,
        play: false,
      },
    ],
    connectors: [],
    zones: [],
    texts: [],
    userIcons: [
      {
        id: "ext-icon-1",
        name: "Triangle",
        svgDataUrl: dataUrl,
        footprint: { w: 2, h: 2 },
        calibration: { scale: 1, dx: 0, dy: 0 },
      },
    ],
    settings: { theme: "auto", stillAll: false },
    view: { panX: 0, panY: 0, zoom: 1 },
  };

  const filePath = testInfo.outputPath("shared.schloopy.json");
  await writeFile(filePath, JSON.stringify(diagram, null, 2), "utf-8");

  await page.getByRole("button", { name: "File" }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("menuitem", { name: "Open file…" }).click(),
  ]);
  await chooser.setFiles(filePath);

  // Node renders from its embedded userIcons even though My icons is empty.
  await expect(nodes(page)).toHaveCount(1);
  await expect(nodes(page).first().locator("img")).toBeVisible();
  const myIcons = page.getByRole("region", { name: "My icons" });
  await expect(myIcons.locator(".library-item")).toHaveCount(0);

  // Toast offers "Add to My icons"; clicking it persists the icon to My icons.
  const addButton = page.getByRole("button", { name: "Add to My icons" });
  await expect(addButton).toBeVisible();
  await addButton.click();
  await expect(myIcons.locator(".library-item", { hasText: "Triangle" })).toBeVisible();
});
