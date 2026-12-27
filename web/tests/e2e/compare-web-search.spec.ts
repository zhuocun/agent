// Compare search follows the chat only in the new UI. Each column keeps its
// own sources. The current UI still sends Compare without search.

import { expect, test, type Page } from "./coverage-fixture";

import { disableGlass, enableGlass, gotoWithGlass } from "./glass-helpers";
import {
  modelModeTrigger,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function enableCompare(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByPlaceholder("Search actions & chats…");
  await expect(input).toBeVisible();
  await input.fill("Compare");
  await page.getByRole("option", { name: "Compare models" }).click();
  await expect(page.getByTestId("compare-tier-bar")).toBeVisible();
}

async function setWebSearch(page: Page, on: boolean): Promise<void> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  const checked = (await toggle.getAttribute("aria-checked")) === "true";
  if (checked !== on) await toggle.click();
  await page.keyboard.press("Escape");
}

function collectSearchBodies(page: Page): Array<{ webSearch?: boolean }> {
  const bodies: Array<{ webSearch?: boolean }> = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
    bodies.push(request.postDataJSON() as { webSearch?: boolean });
  });
  return bodies;
}

test("glass Compare searches on both sides and keeps each side's sources", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await enableCompare(page);

  const bodies = collectSearchBodies(page);
  await page.getByTestId("composer-textarea").fill("Compare with search");
  await page.getByTestId("composer-send").click();
  await expect.poll(() => bodies.length, { timeout: 15_000 }).toBe(2);
  expect(bodies.every((body) => body.webSearch === true)).toBe(true);

  const columns = page.getByTestId("compare-column");
  await expect(columns).toHaveCount(2);
  await expect(columns.nth(0).getByTestId("sources-panel")).toBeVisible({
    timeout: 15_000,
  });
  await expect(columns.nth(1).getByTestId("sources-panel")).toBeVisible({
    timeout: 15_000,
  });
});

test("glass Compare follows Search off and sends neither side a search", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, false);
  await enableCompare(page);

  const bodies = collectSearchBodies(page);
  await page.getByTestId("composer-textarea").fill("Compare with search off");
  await page.getByTestId("composer-send").click();
  await expect.poll(() => bodies.length, { timeout: 15_000 }).toBe(2);
  expect(bodies.every((body) => body.webSearch !== true)).toBe(true);
  await expect(page.getByTestId("sources-panel")).toHaveCount(0);
});

test("the current UI still sends Compare without Web Search", async ({
  page,
}) => {
  await disableGlass(page);
  await page.goto("/");
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await enableCompare(page);

  const bodies = collectSearchBodies(page);
  await page.getByTestId("composer-textarea").fill("Compare without search");
  await page.getByTestId("composer-send").click();
  await expect.poll(() => bodies.length, { timeout: 15_000 }).toBe(2);
  expect(bodies.every((body) => body.webSearch === undefined)).toBe(true);
});

test("a guest Compare send does not search", async ({ page }) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await enableCompare(page);

  const bodies = collectSearchBodies(page);
  await page.getByTestId("composer-textarea").fill("Guest compare");
  await page.getByTestId("composer-send").click();
  await expect.poll(() => bodies.length, { timeout: 15_000 }).toBe(2);
  expect(bodies.every((body) => body.webSearch !== true)).toBe(true);
  await expect(page.getByTestId("sources-panel")).toHaveCount(0);
});
