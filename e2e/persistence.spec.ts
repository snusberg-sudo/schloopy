import { expect, test, type Page } from "@playwright/test";

const item = (page: Page, id: string) => page.locator(`.library-item[data-icon-id="${id}"]`);
const nodes = (page: Page) => page.locator("[data-node-id]");

async function waitForPersistenceReady(page: Page) {
  await page.waitForFunction(() => {
    const lastId = window.localStorage.getItem("schloopy:lastDiagram");
    return window.__schloopy !== undefined && lastId !== null && window.__schloopy.getDiagram().id === lastId;
  });
}

test("persists added nodes across page reload", async ({ page }) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  await item(page, "hairline/router").dblclick();
  await expect(nodes(page)).toHaveCount(1);

  // Wait past the 500ms autosave debounce so the write lands in IndexedDB.
  await page.waitForTimeout(800);

  await page.reload();
  await waitForPersistenceReady(page);

  await expect(nodes(page)).toHaveCount(1);
  await expect(nodes(page).first()).toHaveAttribute("data-icon-id", "hairline/router");
});

test("creates a second diagram, switches back, renames, duplicates and deletes with confirmation", async ({ page }) => {
  await page.goto("/");
  await waitForPersistenceReady(page);

  // Add a node to the first diagram and give it a distinctive title.
  const titleInput = page.getByLabel("Diagram title");
  await titleInput.fill("First system");
  await titleInput.press("Enter");
  await item(page, "hairline/router").dblclick();
  await expect(nodes(page)).toHaveCount(1);

  // Open Diagrams drawer and create a second diagram (flushes autosave before switching).
  await page.getByTestId("diagrams-button").click();
  const drawer = page.getByRole("complementary", { name: "Diagrams" });
  await expect(drawer).toBeVisible();

  await drawer.getByRole("button", { name: "New diagram" }).click();
  await expect(nodes(page)).toHaveCount(0);
  await expect(titleInput).toHaveValue("Untitled diagram");

  // Add a different node to the second diagram.
  await item(page, "hairline/cabinet").dblclick();
  await expect(nodes(page)).toHaveCount(1);
  await expect(nodes(page).first()).toHaveAttribute("data-icon-id", "hairline/cabinet");

  // Switch back to the first diagram; its router node must be intact.
  await page.getByTestId("diagrams-button").click();
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "First system", exact: true }).click();

  await expect(titleInput).toHaveValue("First system");
  await expect(nodes(page)).toHaveCount(1);
  await expect(nodes(page).first()).toHaveAttribute("data-icon-id", "hairline/router");

  // Rename, duplicate, and delete with confirmation dialog.
  await page.getByTestId("diagrams-button").click();
  await drawer.getByRole("button", { name: "Actions for First system" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const renameInput = drawer.getByLabel("Rename diagram");
  await renameInput.fill("Core platform");
  await renameInput.press("Enter");
  await expect(titleInput).toHaveValue("Core platform");

  await drawer.getByRole("button", { name: "Actions for Core platform" }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(titleInput).toHaveValue("Core platform copy");
  await expect(nodes(page)).toHaveCount(1);

  await drawer.getByRole("button", { name: "Actions for Core platform copy" }).click();
  await page.getByRole("menuitem", { name: "Delete diagram" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete diagram?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Delete diagram" }).click();
  await expect(dialog).toBeHidden();
  await expect(drawer.getByRole("button", { name: "Core platform copy", exact: true })).toHaveCount(0);
});

test("Review Focus 2: shows storage banner and allows editing when indexedDB.open throws", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(IDBFactory.prototype, "open", {
      configurable: true,
      value: () => {
        throw new DOMException("IndexedDB disabled", "SecurityError");
      },
    });
  });

  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);

  await expect(
    page.getByText("This browser isn't saving your diagrams. Use Save to keep a file."),
  ).toBeVisible();

  await item(page, "hairline/router").dblclick();
  await expect(nodes(page)).toHaveCount(1);
});

test("Review Focus 3: two-tab conflict blocks autosave on stale tab and preserves remote node on reload", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const pageA = await context.newPage();
  await pageA.goto("/");
  await waitForPersistenceReady(pageA);

  const pageB = await context.newPage();
  await pageB.goto("/");
  await waitForPersistenceReady(pageB);

  const idA = await pageA.evaluate(() => window.__schloopy!.getDiagram().id);
  const idB = await pageB.evaluate(() => window.__schloopy!.getDiagram().id);
  expect(idB).toBe(idA);

  // Page B adds a router node; once autosaved, Page A must show the conflict banner.
  await item(pageB, "hairline/router").dblclick();
  await expect(nodes(pageB)).toHaveCount(1);

  await expect(pageA.getByText("This diagram was changed in another tab")).toBeVisible({ timeout: 5000 });
  const reloadBtn = pageA.getByRole("button", { name: "Reload" });
  await expect(reloadBtn).toBeVisible();

  // Page A's next edit must NOT save over Page B's work.
  await item(pageA, "hairline/cabinet").dblclick();
  await expect(nodes(pageA)).toHaveCount(1);
  await expect(nodes(pageA).first()).toHaveAttribute("data-icon-id", "hairline/cabinet");
  await pageA.waitForTimeout(800);

  // Clicking Reload in Page A loads Page B's router node and discards A's unsaved cabinet.
  await reloadBtn.click();
  await expect(pageA.getByText("This diagram was changed in another tab")).toBeHidden();
  await expect(nodes(pageA)).toHaveCount(1);
  await expect(nodes(pageA).first()).toHaveAttribute("data-icon-id", "hairline/router");

  // Full page reload also confirms B's router node survived in IndexedDB.
  await pageA.reload();
  await waitForPersistenceReady(pageA);
  await expect(nodes(pageA)).toHaveCount(1);
  await expect(nodes(pageA).first()).toHaveAttribute("data-icon-id", "hairline/router");

  await context.close();
});
