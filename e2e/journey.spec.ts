import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { Diagram } from "../src/core/model";

const item = (page: Page, id: string) => page.locator(`.library-item[data-icon-id="${id}"]`);
const canvas = (page: Page) => page.getByTestId("canvas");
const nodes = (page: Page) => page.locator("[data-node-id]");
const connectors = (page: Page) => page.locator("[data-connector-id]");
const zones = (page: Page) => page.locator("[data-zone-id]");
const texts = (page: Page) => page.locator("[data-text-id]");

async function waitForPersistenceReady(page: Page) {
  await page.waitForFunction(() => {
    const lastId = window.localStorage.getItem("schloopy:lastDiagram");
    return window.__schloopy !== undefined && lastId !== null && window.__schloopy.getDiagram().id === lastId;
  });
}

async function atCanvas(page: Page, p: { x: number; y: number }) {
  const box = (await canvas(page).boundingBox())!;
  return { x: box.x + p.x, y: box.y + p.y };
}

async function dragOnCanvas(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const a = await atCanvas(page, from);
  const b = await atCanvas(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

function normalizeForCompare(d: Diagram) {
  const { id: _id, title, ...rest } = d;
  return {
    ...rest,
    title: title.replace(/ \(imported\)$/, ""),
  };
}

test("full user journey: build, connect, zone, text, undo/redo, view/edit, save, delete and reopen", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  const toolbar = page.getByRole("toolbar", { name: "Diagram toolbar" });
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const drawer = page.getByRole("complementary", { name: "Diagrams" });

  // 1. Create a new diagram via the Diagrams drawer and name it.
  await page.getByTestId("diagrams-button").click();
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "New diagram" }).click();
  await expect(drawer).toBeHidden();
  await expect(nodes(page)).toHaveCount(0);

  const titleInput = toolbar.getByLabel("Diagram title");
  await titleInput.fill("Production topology");
  await titleInput.press("Enter");
  await expect(titleInput).toHaveValue("Production topology");

  // 2. Place 4 package icons onto well-spaced tiles (initial view is pan 0,0, zoom 1).
  // Footprint centers:
  //   router  at tile (7, -1)  -> (512, 256)
  //   cabinet at tile (11, -1) -> (768, 384)
  //   vault   at tile (8, 2)   -> (384, 384)
  //   lockers at tile (12, 2)  -> (640, 512)
  const routerPos = { x: 512, y: 256 };
  const cabinetPos = { x: 768, y: 384 };
  const vaultPos = { x: 384, y: 384 };
  const lockersPos = { x: 640, y: 512 };

  await item(page, "hairline/router").dragTo(canvas(page), { targetPosition: routerPos });
  await item(page, "hairline/cabinet").dragTo(canvas(page), { targetPosition: cabinetPos });
  await item(page, "hairline/vault").dragTo(canvas(page), { targetPosition: vaultPos });
  await item(page, "hairline/lockers").dragTo(canvas(page), { targetPosition: lockersPos });

  await expect(nodes(page)).toHaveCount(4);
  await expect(page.locator("[data-node-id][data-icon-id='hairline/router']")).toHaveAttribute("data-tile", "7,-1");
  await expect(page.locator("[data-node-id][data-icon-id='hairline/cabinet']")).toHaveAttribute("data-tile", "11,-1");
  await expect(page.locator("[data-node-id][data-icon-id='hairline/vault']")).toHaveAttribute("data-tile", "8,2");
  await expect(page.locator("[data-node-id][data-icon-id='hairline/lockers']")).toHaveAttribute("data-tile", "12,2");

  // 3. Connect 3 pairs: one dashed, one with forward flow, one solid/static.
  await toolbar.getByRole("button", { name: "Connect" }).click();

  // Pair 1: router -> cabinet (dashed)
  await dragOnCanvas(page, routerPos, cabinetPos);
  await expect(connectors(page)).toHaveCount(1);
  await expect(inspector).toBeVisible();
  await inspector.getByRole("button", { name: "Dashed" }).click();
  await expect(connectors(page).nth(0)).toHaveAttribute("data-style", "dashed");

  // Pair 2: cabinet -> lockers (forward flow)
  await dragOnCanvas(page, cabinetPos, lockersPos);
  await expect(connectors(page)).toHaveCount(2);
  const forwardBtn = inspector.getByRole("button", { name: "Forward" });
  await forwardBtn.click();
  await expect(forwardBtn).toHaveAttribute("aria-pressed", "true");

  // Pair 3: router -> vault (solid, no flow)
  await dragOnCanvas(page, routerPos, vaultPos);
  await expect(connectors(page)).toHaveCount(3);

  // 4. Add a zone around two nodes (router at 7,-1 and cabinet at 11,-1).
  // Tiles (6, -2) -> (512, 128) to (14, 1) -> (832, 480).
  await toolbar.getByRole("button", { name: "Zone" }).click();
  await dragOnCanvas(page, { x: 512, y: 128 }, { x: 832, y: 480 });
  await expect(zones(page)).toHaveCount(1);
  await expect(zones(page).first()).toHaveAttribute("data-from", "6,-2");
  await expect(zones(page).first()).toHaveAttribute("data-to", "14,1");

  // 5. Add a text label at tile (11, 4) -> (448, 480).
  await toolbar.getByRole("button", { name: "Text" }).click();
  const textPt = await atCanvas(page, { x: 448, y: 480 });
  await page.mouse.click(textPt.x, textPt.y);
  const textInput = page.getByTestId("text-editor");
  await expect(textInput).toBeFocused();
  await page.keyboard.type("Edge cluster");
  await page.keyboard.press("Enter");
  await expect(textInput).toHaveCount(0);
  await expect(texts(page)).toHaveCount(1);
  await expect(texts(page).first()).toHaveText("Edge cluster");

  // 6. Undo the last 3 steps (text content commit, text creation, zone creation), then redo them.
  const undoBtn = toolbar.getByRole("button", { name: "Undo" });
  const redoBtn = toolbar.getByRole("button", { name: "Redo" });

  await undoBtn.click();
  await expect(texts(page)).toHaveCount(1);
  await expect(texts(page).first()).toHaveText("");

  await undoBtn.click();
  await expect(texts(page)).toHaveCount(0);
  await expect(zones(page)).toHaveCount(1);

  await undoBtn.click();
  await expect(zones(page)).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(4);
  await expect(connectors(page)).toHaveCount(3);

  await redoBtn.click();
  await expect(zones(page)).toHaveCount(1);
  await expect(texts(page)).toHaveCount(0);

  await redoBtn.click();
  await expect(texts(page)).toHaveCount(1);

  await redoBtn.click();
  await expect(texts(page).first()).toHaveText("Edge cluster");
  await expect(zones(page).first()).toHaveAttribute("data-from", "6,-2");
  await expect(zones(page).first()).toHaveAttribute("data-to", "14,1");

  // 7. Switch to View mode and verify view-mode state, then switch back to Edit mode.
  await toolbar.getByRole("button", { name: "View" }).click();
  await expect(page.locator(".library-panel")).toHaveAttribute("data-hidden", "true");
  await expect(page.locator(".inspector")).toHaveAttribute("data-hidden", "true");
  await expect(page.locator(".library-panel")).toBeHidden();
  await expect(page.locator(".inspector")).toBeHidden();
  await expect(page.locator("[data-node-id][data-icon-id='hairline/router'] [data-figure-host]")).toHaveCSS(
    "pointer-events",
    "auto",
  );
  await expect(page.locator(".connector.flow-forward")).toHaveCount(1);

  await toolbar.getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".library-panel")).toBeVisible();

  // Capture pre-save diagram state.
  const preSave = await page.evaluate(() => window.__schloopy!.getDiagram());
  expect(preSave.nodes).toHaveLength(4);
  expect(preSave.connectors).toHaveLength(3);
  expect(preSave.connectors.filter((c) => c.style === "dashed")).toHaveLength(1);
  expect(preSave.connectors.filter((c) => c.flow === "forward")).toHaveLength(1);
  expect(preSave.zones).toHaveLength(1);
  expect(preSave.texts).toHaveLength(1);

  // 8. Save the diagram to a file.
  await toolbar.getByRole("button", { name: "File" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("menuitem", { name: "Save to file" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("production-topology.schloopy.json");
  const savedPath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(savedPath);

  const savedJson = JSON.parse(await readFile(savedPath, "utf-8")) as Diagram;
  expect(normalizeForCompare(savedJson)).toEqual(normalizeForCompare(preSave));

  // 9. Delete the diagram from the Diagrams drawer (with confirmation).
  await page.getByTestId("diagrams-button").click();
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "Actions for Production topology" }).click();
  await page.getByRole("menuitem", { name: "Delete diagram" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete diagram?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Delete diagram" }).click();
  await expect(dialog).toBeHidden();
  await expect(drawer.getByRole("button", { name: "Production topology", exact: true })).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(0);

  if (await drawer.isVisible()) {
    await page.getByTestId("diagrams-button").click();
    await expect(drawer).toBeHidden();
  }

  // 10. Reopen the saved file via File -> Open file… and verify it matches the pre-save JSON.
  await toolbar.getByRole("button", { name: "File" }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("menuitem", { name: "Open file…" }).click(),
  ]);
  await chooser.setFiles(savedPath);

  await expect(nodes(page)).toHaveCount(4);
  await expect(connectors(page)).toHaveCount(3);
  await expect(zones(page)).toHaveCount(1);
  await expect(texts(page)).toHaveCount(1);
  await expect(texts(page).first()).toHaveText("Edge cluster");

  const reopened = await page.evaluate(() => window.__schloopy!.getDiagram());
  expect(reopened.id).not.toBe(preSave.id);
  expect(normalizeForCompare(reopened)).toEqual(normalizeForCompare(preSave));
});
