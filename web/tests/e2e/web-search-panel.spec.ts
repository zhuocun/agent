// Web-search consolidation — FE↔BE e2e against the real BE + fake provider.
//
// Web-search tool calls and the search status line fold into a single
// `web-search-panel` instead of separate tool cards plus a status row.

import { expect, test, type Page } from "./coverage-fixture";

import { modelModeTrigger, signInAsNewAccount, waitForBootstrap } from "./helpers";

async function enableWebSearch(page: Page): Promise<void> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
}

test.describe("web search panel consolidation", () => {
  test("a single web-search turn renders one consolidated panel with live status", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);

    const composer = page.getByTestId("composer-textarea");
    // Hold the fake search so the live label stays up until this assertion
    // runs. The default fake turn can finish before a slow coverage paint.
    await composer.fill("HOLD_SEARCH: What is the latest on Playwright?");
    await page.getByTestId("composer-send").click();

    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toBeVisible({ timeout: 15_000 });
    const panel = assistant.getByTestId("web-search-panel");
    await expect(panel).toBeVisible({ timeout: 15_000 });

    await expect(assistant).toHaveAttribute("data-status", /submitted|streaming/, {
      timeout: 15_000,
    });
    await expect(panel.getByText("Searching the web…")).toBeVisible({
      timeout: 15_000,
    });

    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 15_000,
    });
    await expect(panel.getByTestId("web-search-trigger")).toContainText("1 query");
    await expect(assistant.getByTestId("tool-call-part")).toHaveCount(0);
    await expect(assistant.getByText("Searching the web…")).toHaveCount(0);

    // Regression guard for the blank-after-tools bug: a settled search turn
    // must surface its grounded answer body, not just the search panel.
    await expect(assistant.getByTestId("assistant-answer")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("multiple web-search queries fold into one panel", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);

    const composer = page.getByTestId("composer-textarea");
    await composer.fill("WEB_SEARCH_MULTI: rust vs go");
    await page.getByTestId("composer-send").click();

    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 15_000,
    });

    const panel = assistant.getByTestId("web-search-panel");
    await expect(panel).toHaveCount(1);
    await expect(panel.getByTestId("web-search-trigger")).toContainText("2 queries");

    // Regression guard for the blank-after-tools bug: the grounded answer body
    // renders alongside the consolidated multi-query panel.
    await expect(assistant.getByTestId("assistant-answer")).toBeVisible({
      timeout: 15_000,
    });

    await panel.getByTestId("web-search-trigger").click();
    const runs = panel.getByTestId("web-search-run");
    await expect(runs).toHaveCount(2);
    await expect(runs.first()).toContainText("rust vs go");
    await expect(runs.nth(1)).toContainText("rust vs go follow-up");
    await expect(panel).not.toContainText('{"query"');
    await expect(panel.getByTestId("tool-result-part")).toHaveCount(0);
    await expect(assistant.getByTestId("tool-call-part")).toHaveCount(0);
  });
});
