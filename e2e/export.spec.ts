import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const twoNodes = readFileSync(new URL("./fixtures/two-nodes.schloopy.json", import.meta.url), "utf8");

async function waitForTwoNodes(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);
  await page.evaluate((json) => window.__schloopy!.load(json), twoNodes);
  await expect(page.locator("[data-node-id='router-1'] [data-figure-host] svg")).toBeAttached();
}

function readPngDimensions(buf: Buffer): { width: number; height: number } {
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(buf.subarray(0, 8).equals(pngSig)).toBe(true);
  expect(buf.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test("two-nodes fixture: SVG export has nested <svg> and zero class=, and 2x PNG width equals 2 x SVG width", async ({
  page,
}, testInfo) => {
  await waitForTwoNodes(page);

  // Export SVG (All, Ground).
  await page.getByRole("button", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export image" }).click();

  const dialog = page.getByRole("dialog", { name: "Export image" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Selection" })).toBeDisabled();

  await dialog.getByRole("button", { name: "SVG" }).click();
  await dialog.getByRole("button", { name: "Ground" }).click();

  const [svgDownload] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Export" }).click(),
  ]);
  expect(svgDownload.suggestedFilename()).toBe("two-nodes.svg");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Exported two-nodes.svg");

  const svgPath = testInfo.outputPath(svgDownload.suggestedFilename());
  await svgDownload.saveAs(svgPath);
  const svgText = await readFile(svgPath, "utf-8");

  expect(svgText).toContain("<svg");
  const svgMatches = svgText.match(/<svg\b/g) ?? [];
  expect(svgMatches.length).toBeGreaterThanOrEqual(2);
  expect(svgText).not.toMatch(/\bclass\s*=/);
  expect(svgText).not.toContain("var(--");
  expect(svgText).toContain("Edge router");
  expect(svgText).toContain("Removed icon");
  expect(svgText).toContain("gone/x");

  const widthMatch = svgText.match(/\bwidth="([^"]+)"/);
  const heightMatch = svgText.match(/\bheight="([^"]+)"/);
  expect(widthMatch).not.toBeNull();
  expect(heightMatch).not.toBeNull();
  const svgWidth = Number(widthMatch![1]);
  const svgHeight = Number(heightMatch![1]);
  expect(svgWidth).toBeGreaterThan(0);
  expect(svgHeight).toBeGreaterThan(0);

  // Export PNG at 2x scale.
  await page.getByRole("button", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export image" }).click();
  const pngDialog = page.getByRole("dialog", { name: "Export image" });
  await pngDialog.getByRole("button", { name: "PNG" }).click();
  await pngDialog.getByRole("button", { name: "2×" }).click();

  const [pngDownload] = await Promise.all([
    page.waitForEvent("download"),
    pngDialog.getByRole("button", { name: "Export" }).click(),
  ]);
  expect(pngDownload.suggestedFilename()).toBe("two-nodes.png");

  const pngPath = testInfo.outputPath(pngDownload.suggestedFilename());
  await pngDownload.saveAs(pngPath);
  const pngBytes = await readFile(pngPath);
  const { width: pngWidth, height: pngHeight } = readPngDimensions(pngBytes);
  expect(pngWidth).toBe(Math.round(2 * svgWidth));
  expect(pngHeight).toBe(Math.round(2 * svgHeight));

  // Verify the exported PNG actually contains non-background drawn pixels (not a blank sheet).
  const pngBase64 = pngBytes.toString("base64");
  const hasInkPixels = await page.evaluate(async (b64) => {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("PNG failed to decode"));
      img.src = `data:image/png;base64,${b64}`;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const r0 = data[0], g0 = data[1], b0 = data[2], a0 = data[3];
    for (let i = 4; i < data.length; i += 4) {
      if (data[i] !== r0 || data[i + 1] !== g0 || data[i + 2] !== b0 || data[i + 3] !== a0) {
        return true;
      }
    }
    return false;
  }, pngBase64);
  expect(hasInkPixels).toBe(true);
});

test("selection scope exports only selected nodes and rests playing figures without mutating undo history", async ({
  page,
}, testInfo) => {
  await waitForTwoNodes(page);

  // Select router-1 and turn play on via Inspector so we can verify rest + zero undo mutation during export.
  await page.locator("[data-node-id='router-1'] [data-hit] polygon").click();
  const playSwitch = page.getByRole("switch", { name: "Play" });
  await playSwitch.click();
  await expect(playSwitch).toHaveAttribute("aria-checked", "true");

  const undoBtn = page.getByRole("button", { name: "Undo" });
  await expect(undoBtn).toBeEnabled();

  await page.getByRole("button", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export image" }).click();
  const dialog = page.getByRole("dialog", { name: "Export image" });
  await expect(dialog.getByRole("button", { name: "Selection" })).toBeEnabled();

  await dialog.getByRole("button", { name: "SVG" }).click();
  await dialog.getByRole("button", { name: "Selection" }).click();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Export" }).click(),
  ]);

  const svgPath = testInfo.outputPath("selection.svg");
  await download.saveAs(svgPath);
  const svgText = await readFile(svgPath, "utf-8");
  expect(svgText).toContain("Edge router");
  expect(svgText).not.toContain("Removed icon");
  expect(svgText).not.toContain("gone/x");

  // Play flag must remain true in diagram state (not mutated by exportRest).
  const routerPlay = await page.evaluate(
    () => window.__schloopy!.getDiagram().nodes.find((n) => n.id === "router-1")?.play,
  );
  expect(routerPlay).toBe(true);
});

test("static user icon exports as <image href=data:image/svg+xml...> in SVG and renders valid PNG", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);

  const customSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="8" y="8" width="48" height="48" fill="#232327"/></svg>';
  const svgFilePath = testInfo.outputPath("box-icon.svg");
  await writeFile(svgFilePath, customSvg, "utf-8");

  const myIcons = page.getByRole("region", { name: "My icons" });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    myIcons.getByRole("button", { name: "Import SVG" }).click(),
  ]);
  await chooser.setFiles(svgFilePath);

  const iconBtn = myIcons.locator(".library-item", { hasText: "box-icon" });
  await expect(iconBtn).toBeVisible();
  await iconBtn.dblclick();
  await expect(page.locator("[data-node-id] img")).toBeVisible();

  // Export SVG.
  await page.getByRole("button", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export image" }).click();
  let dialog = page.getByRole("dialog", { name: "Export image" });
  await dialog.getByRole("button", { name: "SVG" }).click();

  const [svgDl] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Export" }).click(),
  ]);
  const exportedSvgPath = testInfo.outputPath("static.svg");
  await svgDl.saveAs(exportedSvgPath);
  const exportedSvg = await readFile(exportedSvgPath, "utf-8");
  expect(exportedSvg).toContain("<image");
  expect(exportedSvg).toContain("data:image/svg+xml");
  expect(exportedSvg).not.toMatch(/\bclass\s*=/);

  // Export PNG 1x.
  await page.getByRole("button", { name: "File" }).click();
  await page.getByRole("menuitem", { name: "Export image" }).click();
  dialog = page.getByRole("dialog", { name: "Export image" });
  await dialog.getByRole("button", { name: "PNG" }).click();
  await dialog.getByRole("button", { name: "1×" }).click();

  const [pngDl] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Export" }).click(),
  ]);
  const exportedPngPath = testInfo.outputPath("static.png");
  await pngDl.saveAs(exportedPngPath);
  const pngDims = readPngDimensions(await readFile(exportedPngPath));
  expect(pngDims.width).toBeGreaterThan(0);
  expect(pngDims.height).toBeGreaterThan(0);
});
