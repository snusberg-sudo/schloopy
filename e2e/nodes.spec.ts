import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const twoNodes = readFileSync(new URL("./fixtures/two-nodes.schloopy.json", import.meta.url), "utf8");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__schloopy !== undefined);
  await page.evaluate((json) => window.__schloopy!.load(json), twoNodes);
});

test("renders both nodes with their tiles, in depth order", async ({ page }) => {
  const nodes = page.locator("[data-node-id]");
  await expect(nodes).toHaveCount(2);
  await expect(nodes.nth(0)).toHaveAttribute("data-node-id", "router-1");
  await expect(nodes.nth(0)).toHaveAttribute("data-tile", "0,0");
  await expect(nodes.nth(1)).toHaveAttribute("data-icon-id", "gone/x");
});

test("the router figure mounts a live svg and is inert in edit mode", async ({ page }) => {
  const host = page.locator("[data-node-id='router-1'] [data-figure-host]");
  await expect(host.locator("svg").first()).toBeAttached();
  await expect(host).toHaveCSS("pointer-events", "none");
  await expect(host).toHaveAttribute("tabindex", "-1");
});

test("an unknown icon shows a placeholder with its id", async ({ page }) => {
  const placeholder = page.locator("[data-node-id='gone-1'] [data-placeholder]");
  await expect(placeholder).toBeVisible();
  await expect(placeholder).toHaveText("gone/x");
});

test("labels show under the nodes with their full text in title", async ({ page }) => {
  const label = page.locator("[data-node-id='router-1'] .node__label");
  await expect(label).toHaveText("Edge router");
  await expect(label).toHaveAttribute("title", "Edge router");
});

test("getDiagram returns the loaded diagram", async ({ page }) => {
  const ids = await page.evaluate(() => window.__schloopy!.getDiagram().nodes.map((n) => n.id));
  expect(ids).toEqual(["router-1", "gone-1"]);
});
