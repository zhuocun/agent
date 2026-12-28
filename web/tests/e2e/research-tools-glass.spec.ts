// Area D glass: research, tools and sources. Flag on. Existing flag-off
// specs stay unchanged.

import { expect, test, type Page } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import {
  BE_URL,
  modelModeTrigger,
  reloadIntoConversation,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function enableWebSearch(page: Page): Promise<void> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  if ((await toggle.getAttribute("aria-checked")) !== "true") {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
}

async function enableDeepResearch(page: Page): Promise<void> {
  await modelModeTrigger(page).click();
  const toggle = page.getByTestId("deep-research-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  if ((await toggle.getAttribute("aria-checked")) !== "true") {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
}

async function send(page: Page, text: string): Promise<void> {
  await page.getByTestId("composer-textarea").fill(text);
  await page.getByTestId("composer-send").click();
}

async function waitDone(page: Page): Promise<void> {
  await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 30_000 },
  );
}

async function pauseOnPlan(
  page: Page,
  prompt = "DEEP_RESEARCH: alpha topic | beta topic",
): Promise<void> {
  await send(page, prompt);
  const paused = page.getByTestId("assistant-message").last();
  await expect(paused).toHaveAttribute("data-status", "awaiting_approval", {
    timeout: 20_000,
  });
  await expect(paused.getByTestId("plan-approval-detail")).toBeVisible();
}

test.describe("area D glass research, tools and sources", () => {
  test("phone sources open a sheet of grouped cells", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    await send(page, "What is the latest on Playwright?");
    await waitDone(page);

    const trigger = page.getByTestId("sources-panel").getByRole("button");
    await expect(trigger).toBeVisible();
    await trigger.click();

    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { name: /Sources/ })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Close details" })).toHaveCount(
      0,
    );
    await expect(sheet.getByRole("button", { name: "Close" })).toHaveCount(1);
    const cards = sheet.getByTestId("source-card");
    await expect(cards.first()).toBeVisible();
    await expect(cards.first()).toHaveClass(/g-d-cell/);
    const box = await cards.first().boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    const href = await cards.first().getAttribute("href");
    expect(href ?? "").toMatch(/^https?:\/\//);
    await expect(cards.first()).toHaveAttribute("target", "_blank");
  });

  test("wide sources open the details panel as rows", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    await send(page, "What is the latest on Playwright?");
    await waitDone(page);

    await page.getByTestId("sources-panel").getByRole("button").click();
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details).toBeVisible();
    await expect(details.getByRole("heading", { name: /Sources/ })).toBeVisible();
    const card = details.getByTestId("source-card").first();
    await expect(card).toHaveClass(/g-d-sc/);
    await expect(page.getByRole("heading", { name: /Sources/ })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Close details" })).toHaveCount(
      1,
    );
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(details).toBeHidden();
    await expect(page.getByTestId("sources-panel").getByRole("button")).toBeFocused();
  });

  test("hidden research area stays silent", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    await send(page, "What is the latest on Playwright?");
    await waitDone(page);
    await page.getByTestId("sources-panel").getByRole("button").click();
    await expect(page.getByRole("complementary", { name: "Details" })).toBeVisible();

    await expect(page.locator('[data-glass-mount="research-area-glass"]')).toHaveCount(
      2,
    );
    await expect(page.getByRole("button", { name: "Close details" })).toHaveCount(
      1,
    );
    const hiddenFocusable = page.locator(
      "[hidden] [data-glass-mount='research-area-glass'] ~ *",
    );
    await expect(hiddenFocusable).toHaveCount(0);
  });

  test("failed search keeps the failure in the search detail", async ({
    page,
  }) => {
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    await send(page, "FAIL_SEARCH: backend down");
    await waitDone(page);
    const search = page.getByTestId("web-search-panel");
    await expect(search).toBeVisible();
    await expect(search).toContainText("Failed:");
    await expect(page.getByTestId("ungrounded-marker")).toBeVisible();
  });

  test("tool groups keep their summary and per-run detail", async ({ page }) => {
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await send(page, "TOOL_MULTI: what time is it in two zones");
    await waitDone(page);
    const group = page.getByTestId("tool-group-panel");
    await expect(group).toBeVisible();
    await expect(group.getByTestId("tool-group-trigger")).toContainText("calls");
    await expect(group.getByTestId("tool-result-part").first()).toBeVisible();
  });

  test("tool approval works by keyboard and has a group name", async ({
    page,
  }) => {
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await send(page, "TOOL_APPROVE: book a meeting");
    const paused = page.getByTestId("assistant-message").last();
    await expect(paused).toHaveAttribute("data-status", "awaiting_approval", {
      timeout: 20_000,
    });
    const card = paused.getByTestId("tool-call-part");
    await expect(card).toHaveAttribute("role", "group");
    await expect(card).toHaveAccessibleName(/needs approval/);
    const approve = paused.getByTestId("tool-approve");
    await approve.focus();
    await expect(approve).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
  });

  test("research plan card uses the dark research fill", async ({ page }) => {
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.evaluate(() => {
      document.documentElement.classList.add("dark");
    });
    await enableDeepResearch(page);
    await pauseOnPlan(page);
    const card = page.getByTestId("tool-call-part");
    const fill = await card.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(fill).toBe("rgb(26, 27, 31)");
    await expect(card.getByRole("heading", { name: "Review the research plan" })).toBeVisible();
  });

  test("finished research opens Research Details from 768 up", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableDeepResearch(page);
    await pauseOnPlan(page);
    await page.getByTestId("tool-approve").click();
    await waitDone(page);

    const finished = page.getByTestId("assistant-message").last();
    const trigger = finished.getByTestId("subagent-panel-trigger");
    await expect(trigger).toContainText("Deep Research");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.getByRole("heading", { name: "Research Details" })).toBeVisible();
    await expect(details.getByTestId("subagent-row").first()).toBeVisible();
    await expect(details.getByTestId("run-cost-meter")).toBeVisible();
  });

  test("phone research card expands in place", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableDeepResearch(page);
    await pauseOnPlan(page);
    await page.getByTestId("tool-approve").click();
    await waitDone(page);

    const panel = page.getByTestId("assistant-message").last().getByTestId("subagent-panel");
    await panel.getByTestId("subagent-panel-trigger").click();
    await expect(panel.getByTestId("subagent-row").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Research Details" })).toHaveCount(
      0,
    );
  });

  test("stop cancels a held research run", async ({ page }) => {
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableDeepResearch(page);
    await pauseOnPlan(
      page,
      "DEEP_RESEARCH: HOLD_WORKER alpha topic | HOLD_WORKER beta topic",
    );
    await page.getByTestId("tool-approve").click();
    const live = page.getByTestId("assistant-message").last();
    await expect(live.getByTestId("subagent-panel")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(live).toHaveAttribute("data-status", "stopped", {
      timeout: 20_000,
    });
    await expect(live.getByTestId("subagent-outcome-succeeded")).toHaveCount(0);
  });

  test("failed worker is marked failed in research details", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableDeepResearch(page);
    await pauseOnPlan(page, "DEEP_RESEARCH: alpha topic | FAIL_WORKER beta topic");
    await page.getByTestId("tool-approve").click();
    await waitDone(page);
    await page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("subagent-panel-trigger")
      .click();
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.getByTestId("subagent-outcome-failed")).toHaveCount(1);
  });

  test("new chat clears the previous chat sources from details", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    await send(page, "What is the latest on Playwright?");
    await waitDone(page);

    await page.getByTestId("sources-panel").getByRole("button").click();
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.getByTestId("source-card").first()).toBeVisible();
    const previousTitle = await details
      .getByTestId("source-card")
      .first()
      .innerText();

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Details" })).toBeHidden();
    await expect(page.getByText(previousTitle)).toHaveCount(0);
    await expect(page.getByTestId("source-card")).toHaveCount(0);
  });

  test("new chat clears finished Research Details", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableDeepResearch(page);
    await pauseOnPlan(page);
    await page.getByTestId("tool-approve").click();
    await waitDone(page);
    await page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("subagent-panel-trigger")
      .click();
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.getByRole("heading", { name: "Research Details" })).toBeVisible();

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByRole("complementary", { name: "Details" })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Research Details" })).toHaveCount(
      0,
    );
  });

  test("wide Research Details keeps worker search, served model, and sources", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    await enableDeepResearch(page);
    await pauseOnPlan(page);
    await page.getByTestId("tool-approve").click();
    await waitDone(page);

    await page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("subagent-panel-trigger")
      .click();
    const details = page.getByRole("complementary", { name: "Details" });
    await expect(details.getByRole("heading", { name: "Research Details" })).toBeVisible();
    await expect(details.getByTestId("subagent-served-model").first()).toBeVisible();
    await expect(details.getByTestId("subagent-row-web-search").first()).toBeVisible();
    await expect(details.getByTestId("source-card").first()).toBeVisible();
  });

  test("share citation focuses the matching source and returns", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    await send(page, "What is the latest on Playwright?");
    await waitDone(page);

    const conversationId = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    expect(conversationId).toBeTruthy();
    const shareResp = await page.request.post(
      `${BE_URL}/api/conversations/${conversationId}/share`,
    );
    expect(shareResp.ok()).toBe(true);
    const share = (await shareResp.json()) as { sharePath: string };
    await page.goto(`${share.sharePath}?glass=1`);

    const citation = page.getByTestId("citation-marker").first();
    await expect(citation).toBeVisible();
    const sourceId = await citation.getAttribute("data-citation-id");
    expect(sourceId).toBeTruthy();
    await citation.click();
    const card = page.locator(
      `[data-testid="source-card"][data-source-id="${sourceId}"]`,
    );
    await expect(card).toBeVisible();
    await expect(card).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(citation).toBeFocused();
  });

  test("glass partial notes use the design sentences", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableDeepResearch(page);
    await pauseOnPlan(page, "DEEP_RESEARCH: alpha topic | FAIL_WORKER beta topic");
    await page.getByTestId("tool-approve").click();
    await waitDone(page);

    const finished = page.getByTestId("assistant-message").last();
    const note = finished.locator(
      'p.g-d-note[data-testid="partial-synthesis-warning"]',
    );
    await expect(note).toBeVisible();
    await expect(note).toHaveText("Partial answer. 1 worker failed.");
    await expect(
      finished.locator(
        'p[data-testid="partial-synthesis-warning"]:not(.g-d-note)',
      ),
    ).toBeHidden();

    const conversationId = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    expect(conversationId).toBeTruthy();

    let summaryOverride: Record<string, unknown> = {};
    await page.route(`**/api/conversations/${conversationId}`, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch();
      const body = (await response.json()) as {
        messages: Array<{ parts: Array<Record<string, unknown>> }>;
      };
      const last = body.messages[body.messages.length - 1]!;
      for (const part of last.parts) {
        if (part.type === "agentic_run_summary") {
          Object.assign(part, summaryOverride);
        }
      }
      await route.fulfill({ response, json: body });
    });

    summaryOverride = { budgetHalted: true, failedWorkers: 2 };
    await reloadIntoConversation(page, conversationId!);
    await expect(
      page
        .getByTestId("assistant-message")
        .last()
        .locator('p.g-d-note[data-testid="partial-synthesis-warning"]'),
    ).toHaveText("Partial answer. Stopped early to stay within the run budget.");

    summaryOverride = { budgetHalted: false, failedWorkers: 0, outcome: "partial" };
    await reloadIntoConversation(page, conversationId!);
    await expect(
      page
        .getByTestId("assistant-message")
        .last()
        .locator('p.g-d-note[data-testid="partial-synthesis-warning"]'),
    ).toHaveText("Partial answer. Some research steps did not finish.");
  });

  test("stopped research shows the stopped partial sentence", async ({
    page,
  }) => {
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableDeepResearch(page);
    await pauseOnPlan(
      page,
      "DEEP_RESEARCH: HOLD_WORKER alpha topic | HOLD_WORKER beta topic",
    );
    await page.getByTestId("tool-approve").click();
    const live = page.getByTestId("assistant-message").last();
    await expect(live.getByTestId("subagent-panel")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(live).toHaveAttribute("data-status", "stopped", {
      timeout: 20_000,
    });
    await expect(
      live.locator('p.g-d-note[data-testid="partial-synthesis-warning"]'),
    ).toHaveText("Partial answer. You stopped the run.");
  });
});
