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

async function exitCompare(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByPlaceholder("Search actions & chats…");
  await expect(input).toBeVisible();
  await input.fill("Exit compare");
  await page.getByRole("option", { name: "Exit compare" }).click();
  await expect(page.getByTestId("compare-tier-bar")).toHaveCount(0);
}

async function pickCompareTier(
  page: Page,
  slot: 0 | 1,
  tierLabel: string,
): Promise<void> {
  const slotPicker = page.getByTestId(`compare-slot-${slot}`);
  await slotPicker.getByRole("button").click();
  // Wait for one exact label. A sibling slot's menu can still be closing,
  // and Pro's description also contains "Smart".
  const option = page
    .locator('[data-slot="dropdown-menu-item"]:visible')
    .filter({ has: page.getByText(tierLabel, { exact: true }) });
  await expect(option).toHaveCount(1);
  await option.click();
  await expect(
    page.locator('[data-slot="dropdown-menu-item"]:visible'),
  ).toHaveCount(0);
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

test("pressing search in Compare changes the opened chat and waits for the next question", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await enableCompare(page);

  const firstBodies = collectSearchBodies(page);
  await page.getByTestId("composer-textarea").fill("Compare before search off");
  await page.getByTestId("composer-send").click();
  await expect.poll(() => firstBodies.length, { timeout: 15_000 }).toBe(2);
  expect(firstBodies.every((body) => body.webSearch === true)).toBe(true);
  const columns = page.getByTestId("compare-column");
  await expect(columns.nth(0).getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
  const firstAnswer = await columns
    .nth(0)
    .getByTestId("assistant-message")
    .innerText();

  await setWebSearch(page, false);
  await expect(columns.nth(0).getByTestId("assistant-message")).toContainText(
    "Based on the sources",
  );
  expect(firstAnswer).toContain("Based on the sources");

  await exitCompare(page);
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  await expect(page.getByTestId("web-search-toggle")).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await page.keyboard.press("Escape");

  await enableCompare(page);
  const nextBodies = collectSearchBodies(page);
  await page.getByTestId("composer-textarea").fill("Compare after search off");
  await page.getByTestId("composer-send").click();
  await expect.poll(() => nextBodies.length, { timeout: 15_000 }).toBe(2);
  expect(nextBodies.every((body) => body.webSearch !== true)).toBe(true);
});

test("Compare Try Again reuses the search setting the question was sent with", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await enableCompare(page);

  const bodies = collectSearchBodies(page);
  await page.getByTestId("composer-textarea").fill("HOLD_SEARCH: compare retry");
  await page.getByTestId("composer-send").click();
  await expect(page.getByText("Searching the web…").first()).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Stop generating" }).click();
  const retry = page.getByTestId("compare-column-retry").first();
  await expect(retry).toBeVisible({ timeout: 15_000 });

  await setWebSearch(page, false);
  const beforeRetry = bodies.length;
  await retry.click();
  await expect
    .poll(() => bodies.length, { timeout: 15_000 })
    .toBe(beforeRetry + 1);
  expect(bodies[beforeRetry]?.webSearch).toBe(true);
});

test("each Compare side sends its own search flag and reports a distinct state", async ({
  page,
}) => {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      modelTiers?: Array<{
        id: string;
        supportsWebSearch: boolean;
        providerOptions?: Array<{ supportsWebSearch: boolean }>;
      }>;
    };
    if (body.modelTiers) {
      body.modelTiers = body.modelTiers.map((tier) =>
        tier.id === "smart"
          ? {
              ...tier,
              supportsWebSearch: false,
              providerOptions: tier.providerOptions?.map((option) => ({
                ...option,
                supportsWebSearch: false,
              })),
            }
          : tier,
      );
    }
    await route.fulfill({ response, json: body });
  });

  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await enableCompare(page);
  await pickCompareTier(page, 0, "Fast");
  await pickCompareTier(page, 1, "Smart");

  const bodies: Array<{ webSearch?: boolean; tierId?: string }> = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
    bodies.push(
      request.postDataJSON() as { webSearch?: boolean; tierId?: string },
    );
  });

  await page
    .getByTestId("composer-textarea")
    .fill("Compare one side cannot search");
  await page.getByTestId("composer-send").click();
  await expect.poll(() => bodies.length, { timeout: 15_000 }).toBe(2);
  const fast = bodies.find((body) => body.tierId === "fast");
  const smart = bodies.find((body) => body.tierId === "smart");
  expect(fast?.webSearch).toBe(true);
  expect(smart?.webSearch).not.toBe(true);

  const fastColumn = page.locator(
    '[data-testid="compare-column"][data-tier="fast"]',
  );
  const smartColumn = page.locator(
    '[data-testid="compare-column"][data-tier="smart"]',
  );
  await expect(fastColumn.getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
  await expect(smartColumn.getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
  await expect(fastColumn).toHaveAttribute("data-search-state", "requested");
  await expect(smartColumn).toHaveAttribute("data-search-state", "unsupported");
});

test("a failed Compare search is distinct from a side that cannot search", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await enableCompare(page);

  await page.getByTestId("composer-textarea").fill("FAIL_SEARCH: compare failed");
  await page.getByTestId("composer-send").click();
  const columns = page.getByTestId("compare-column");
  await expect(columns.nth(0).getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
  await expect(columns.nth(0)).toHaveAttribute("data-search-state", "failed");
  await expect(columns.nth(1)).toHaveAttribute("data-search-state", "failed");
});

