import { readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { loadDiagram } from "../src/core/schema";

const item = (page: Page, id: string) => page.locator(`.library-item[data-icon-id="${id}"]`);
const nodes = (page: Page) => page.locator("[data-node-id]");

async function waitForPersistenceReady(page: Page) {
  await page.waitForFunction(() => {
    const lastId = window.localStorage.getItem("schloopy:lastDiagram");
    return window.__schloopy !== undefined && lastId !== null && window.__schloopy.getDiagram().id === lastId;
  });
}

async function openFileFromMenu(page: Page, filePath: string) {
  await page.getByRole("button", { name: "File" }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("menuitem", { name: "Open file…" }).click(),
  ]);
  await chooser.setFiles(filePath);
}

test("Save to file downloads valid JSON and Open file imports as a new diagram while keeping the current one", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  // Give the current diagram a title with punctuation and add a node.
  const titleInput = page.getByLabel("Diagram title");
  await titleInput.fill("My AWS: prod");
  await titleInput.press("Enter");
  await item(page, "hairline/router").dblclick();
  await expect(nodes(page)).toHaveCount(1);

  const originalId = await page.evaluate(() => window.__schloopy!.getDiagram().id);

  // Save to file via File menu.
  await page.getByRole("button", { name: "File" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("menuitem", { name: "Save to file" }).click(),
  ]);

  expect(download.suggestedFilename()).toBe("my-aws-prod.schloopy.json");
  await expect(page.getByRole("menu", { name: "File" })).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Saved to my-aws-prod.schloopy.json");

  const savedPath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(savedPath);

  const rawJson = JSON.parse(await readFile(savedPath, "utf-8"));
  const validated = loadDiagram(rawJson);
  expect(validated.ok).toBe(true);
  if (!validated.ok) return;
  expect(validated.diagram.title).toBe("My AWS: prod");
  expect(validated.diagram.nodes).toHaveLength(1);
  expect(validated.diagram.nodes[0]?.iconId).toBe("hairline/router");

  // Mutate the original diagram (add a second node) before opening the saved file,
  // to verify the current diagram is flushed and kept intact when importing.
  await item(page, "hairline/cabinet").dblclick();
  await expect(nodes(page)).toHaveCount(2);

  // Open the saved file; it should import as a new diagram with " (imported)" suffix.
  await openFileFromMenu(page, savedPath);
  await expect(titleInput).toHaveValue("My AWS: prod (imported)");
  await expect(nodes(page)).toHaveCount(1);
  await expect(nodes(page).first()).toHaveAttribute("data-icon-id", "hairline/router");

  const importedId = await page.evaluate(() => window.__schloopy!.getDiagram().id);
  expect(importedId).not.toBe(originalId);

  // Diagram list must contain both diagrams; switching back restores the 2-node original.
  await page.getByTestId("diagrams-button").click();
  const drawer = page.getByRole("complementary", { name: "Diagrams" });
  await expect(drawer.getByRole("button", { name: "My AWS: prod (imported)", exact: true })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "My AWS: prod", exact: true })).toBeVisible();

  await drawer.getByRole("button", { name: "My AWS: prod", exact: true }).click();
  await expect(titleInput).toHaveValue("My AWS: prod");
  await expect(nodes(page)).toHaveCount(2);
});

test("Open file shows a dismissible warning toast for dangling connectors and keeps unique title", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  const warningDiagram = {
    schemaVersion: 1,
    id: "external-id-1",
    title: "Staging cluster",
    nodes: [
      {
        id: "n1",
        iconId: "hairline/router",
        tile: { x: 0, y: 0 },
        intensity: 1,
        play: true,
      },
    ],
    connectors: [
      {
        id: "broken-conn",
        from: { nodeId: "n1" },
        to: { nodeId: "missing-node" },
        waypoints: [],
        style: "solid",
        flow: "none",
      },
    ],
    zones: [],
    texts: [],
    userIcons: [],
    settings: { theme: "auto", stillAll: false },
    view: { panX: 0, panY: 0, zoom: 1 },
  };

  const filePath = testInfo.outputPath("staging.schloopy.json");
  await writeFile(filePath, JSON.stringify(warningDiagram, null, 2), "utf-8");

  await openFileFromMenu(page, filePath);

  await expect(page.getByLabel("Diagram title")).toHaveValue("Staging cluster");
  await expect(nodes(page)).toHaveCount(1);

  const toast = page.getByRole("status");
  await expect(toast).toBeVisible();
  await expect(toast).toContainText("broken-conn");

  await toast.getByRole("button", { name: "Dismiss" }).click();
  await expect(toast).toBeHidden();
});

test("Open file shows an error toast on invalid JSON and leaves the current diagram untouched", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  const titleInput = page.getByLabel("Diagram title");
  await titleInput.fill("Keep me");
  await titleInput.press("Enter");
  await item(page, "hairline/router").dblclick();
  await expect(nodes(page)).toHaveCount(1);
  const currentId = await page.evaluate(() => window.__schloopy!.getDiagram().id);

  const badPath = testInfo.outputPath("broken.schloopy.json");
  await writeFile(badPath, "{ this is not valid json", "utf-8");

  await openFileFromMenu(page, badPath);

  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("Not a Schloopy diagram file");

  // Current diagram must be unchanged.
  await expect(titleInput).toHaveValue("Keep me");
  await expect(nodes(page)).toHaveCount(1);
  expect(await page.evaluate(() => window.__schloopy!.getDiagram().id)).toBe(currentId);

  await alert.getByRole("button", { name: "Dismiss" }).click();
  await expect(alert).toBeHidden();
});
