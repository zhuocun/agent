// Area D glass: research, tools and sources. Flag on. Existing flag-off
// specs stay unchanged.

import {
  expect,
  test,
  type BrowserContext,
  type Page,
} from "./coverage-fixture";

import {
  answerShareAfterGlassView,
  gotoWithGlass,
  setGlassToolToggle,
} from "./glass-helpers";
import {
  BE_URL,
  createAccount,
  openFromSidebar,
  reloadIntoConversation,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";
import { FE_URL } from "./shared-config";

// The pane is named after what it shows.
const DETAILS = /Sources?$|^Research Details$/;
const NOTE = '[data-testid="partial-synthesis-warning"]';

async function start(page: Page, width = 1280, height = 800): Promise<void> {
  await page.setViewportSize({ width, height });
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
}

async function answerDone(page: Page, count: number): Promise<void> {
  const answers = page.getByTestId("assistant-message");
  await expect(answers).toHaveCount(count);
  await expect(answers.last()).toHaveAttribute("data-status", "done", {
    timeout: 30_000,
  });
}

async function newChat(page: Page): Promise<void> {
  await page.getByTestId("sidebar-new-chat").click();
  await expect(page.getByTestId("assistant-message")).toHaveCount(0);
}

// The list is newest first. Titles are written by the fake model.
async function regenerate(page: Page): Promise<void> {
  await page.getByTestId("message-actions-overflow").last().click();
  await page.getByRole("menuitem", { name: "Regenerate", exact: true }).click();
}

// Past 80 messages the list unmounts rows that are far away. Repeat the saved
// turn until it does.
async function makeLong(page: Page): Promise<string> {
  const id = await currentChatId(page);
  await page.route(`**/api/conversations/${id}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const body = (await response.json()) as { messages: Array<{ id: string }> };
    const pair = body.messages;
    body.messages = Array.from({ length: 45 }, (_, turn) =>
      pair.map((message) =>
        turn === 44 ? message : { ...message, id: `${message.id}-${turn}` },
      ),
    ).flat();
    await route.fulfill({ response, json: body });
  });
  await reloadIntoConversation(page, id);
  return id;
}

async function scrollThread(page: Page, to: "top" | "bottom"): Promise<void> {
  const list = page.getByRole("region", { name: "Messages" });
  // Rows are measured as they mount, so one jump can land short.
  for (let pass = 0; pass < 4; pass += 1) {
    await list.evaluate((el, edge) => {
      el.scrollTop = edge === "top" ? 0 : el.scrollHeight;
    }, to);
    await page.waitForTimeout(250);
  }
}

// Scrolls to one end in steps, and returns the furthest a row on screen moved
// beyond what the scroll position accounts for.
async function worstShift(page: Page, to: "top" | "bottom"): Promise<number> {
  const list = page.getByRole("region", { name: "Messages" });
  return list.evaluate(async (el, edge) => {
    let worst = 0;
    for (let step = 0; step < 300; step += 1) {
      const start = el.scrollTop;
      const end = el.scrollHeight - el.clientHeight;
      if (edge === "top" ? start <= 0 : start >= end - 1) return worst;
      const box = el.getBoundingClientRect();
      const middle = box.top + box.height / 2;
      const distance = (row: Element) =>
        Math.abs(row.getBoundingClientRect().top - middle);
      const [row] = [
        ...el.querySelectorAll('[data-testid="message-list-row"]'),
      ]
        .filter((each) => each.getBoundingClientRect().height > 0)
        .sort((a, b) => distance(a) - distance(b));
      const top = row.getBoundingClientRect().top;
      el.scrollTop = start + (edge === "top" ? -300 : 300);
      await new Promise((done) => setTimeout(done, 90));
      const moved = row.getBoundingClientRect().top - top;
      worst = Math.max(worst, Math.abs(moved - (start - el.scrollTop)));
    }
    throw new Error(`never reached the ${edge}`);
  }, to);
}

async function openChat(page: Page, index: number): Promise<void> {
  await page.getByTestId("sidebar-conversation-link").nth(index).click();
  await expect(page.getByTestId("assistant-message").last()).toBeVisible();
}

async function currentChatId(page: Page): Promise<string> {
  const row = page.locator("[data-conversation-id]").first();
  await expect(row).toBeVisible();
  return (await row.getAttribute("data-conversation-id"))!;
}

async function sharePage(page: Page): Promise<void> {
  const id = await currentChatId(page);
  const response = await page.request.post(
    `${BE_URL}/api/conversations/${id}/share`,
  );
  expect(response.ok()).toBe(true);
  const { sharePath } = (await response.json()) as { sharePath: string };
  await page.goto(`${sharePath}?glass=1`);
  // The current view paints first; wait for the glass one to replace it.
  await expect(
    page.locator('[data-glass-mount="public-conversation-view-glass"]'),
  ).toBeAttached();
}

// Two research answers in this file share one shape: plan, approve, done.
async function research(page: Page, count: number): Promise<void> {
  await pauseOnPlan(page);
  await page.getByTestId("tool-approve").click();
  // The answered plan's row is hidden but still counted, so a run adds two.
  await answerDone(page, count);
}

// On a phone the Next.js dev badge covers the composer's + button, so choose
// tools at a wide size and come back.
async function setTool(
  page: Page,
  testId: Parameters<typeof setGlassToolToggle>[1],
  on: boolean,
): Promise<void> {
  const size = page.viewportSize();
  const phone = size !== null && size.width < 768;
  if (phone) await page.setViewportSize({ width: 1280, height: 800 });
  await setGlassToolToggle(page, testId, on);
  if (phone) await page.setViewportSize(size);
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
    await setTool(page, "web-search-toggle", true);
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
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await waitDone(page);

    await page.getByTestId("sources-panel").getByRole("button").click();
    const details = page.getByRole("complementary", { name: DETAILS });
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
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await waitDone(page);
    await page.getByTestId("sources-panel").getByRole("button").click();
    await expect(page.getByRole("complementary", { name: DETAILS })).toBeVisible();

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
    await setTool(page, "web-search-toggle", true);
    await send(page, "FAIL_SEARCH: backend down");
    await waitDone(page);
    await page.getByTestId("answer-work-line").click();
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
    await page.getByTestId("answer-work-line").click();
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
    await setTool(page, "deep-research-toggle", true);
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
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page);
    await page.getByTestId("tool-approve").click();
    await waitDone(page);

    const finished = page.getByTestId("assistant-message").last();
    const trigger = finished.getByTestId("subagent-panel-trigger");
    await expect(trigger).toContainText("Deep Research");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const details = page.getByRole("complementary", { name: DETAILS });
    await expect(details.getByRole("heading", { name: "Research Details" })).toBeVisible();
    await expect(details.getByTestId("subagent-row").first()).toBeVisible();
    await expect(details.getByTestId("run-cost-meter")).toBeVisible();
  });

  test("phone research card expands in place", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setTool(page, "deep-research-toggle", true);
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
    await setTool(page, "deep-research-toggle", true);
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
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page, "DEEP_RESEARCH: alpha topic | FAIL_WORKER beta topic");
    await page.getByTestId("tool-approve").click();
    await waitDone(page);
    await page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("subagent-panel-trigger")
      .click();
    const details = page.getByRole("complementary", { name: DETAILS });
    await expect(details.getByTestId("subagent-outcome-failed")).toHaveCount(1);
  });

  test("new chat clears the previous chat sources from details", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await waitDone(page);

    await page.getByTestId("sources-panel").getByRole("button").click();
    const details = page.getByRole("complementary", { name: DETAILS });
    await expect(details.getByTestId("source-card").first()).toBeVisible();
    const previousTitle = await details
      .getByTestId("source-card")
      .first()
      .innerText();

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.getByRole("complementary", { name: DETAILS })).toBeHidden();
    await expect(page.getByText(previousTitle)).toHaveCount(0);
    await expect(page.getByTestId("source-card")).toHaveCount(0);
  });

  test("new chat clears finished Research Details", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page);
    await page.getByTestId("tool-approve").click();
    await waitDone(page);
    await page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("subagent-panel-trigger")
      .click();
    const details = page.getByRole("complementary", { name: DETAILS });
    await expect(details.getByRole("heading", { name: "Research Details" })).toBeVisible();

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByRole("complementary", { name: DETAILS })).toBeHidden();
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
    await setTool(page, "web-search-toggle", true);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page);
    await page.getByTestId("tool-approve").click();
    await waitDone(page);

    await page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("subagent-panel-trigger")
      .click();
    const details = page.getByRole("complementary", { name: DETAILS });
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
    await setTool(page, "web-search-toggle", true);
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
    const { scriptsIn } = await answerShareAfterGlassView(page);
    await page.goto(`${share.sharePath}?glass=1`);
    // The check below is for the page, so it starts once the scripts are in.
    await scriptsIn;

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

  // A finished research answer with one failed worker. The account exists before
  // the first load: every page load takes seconds in coverage shards.
  async function partialResearch(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createAccount(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page, "DEEP_RESEARCH: alpha topic | FAIL_WORKER beta topic");
    await page.getByTestId("tool-approve").click();
    await waitDone(page);
  }

  test("glass partial notes use the design sentences", async ({ page }) => {
    await partialResearch(page);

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
  });

  // One test per saved summary. They share one research answer, so that each
  // test loads the app once: two loads and a research run nearly fill the
  // timeout in coverage shards.
  test.describe("reopened partial notes", () => {
    let cookies: Awaited<ReturnType<BrowserContext["cookies"]>>;
    let conversationId: string;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ baseURL: FE_URL });
      const page = await context.newPage();
      await partialResearch(page);
      conversationId = await currentChatId(page);
      expect(conversationId).toBeTruthy();
      cookies = await context.cookies();
      await context.close();
    });

    for (const [name, summaryOverride, sentence] of [
      [
        "a budget halt",
        { budgetHalted: true, failedWorkers: 2 },
        "Partial answer. Stopped early to stay within the run budget.",
      ],
      [
        "an unfinished run",
        { budgetHalted: false, failedWorkers: 0, outcome: "partial" },
        "Partial answer. Some research steps did not finish.",
      ],
    ] as const) {
      test(`a reopened glass partial note names ${name}`, async ({
        page,
        context,
      }) => {
        await context.addCookies(cookies);
        await page.route(
          `**/api/conversations/${conversationId}`,
          async (route) => {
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
          },
        );

        await page.setViewportSize({ width: 1280, height: 800 });
        await gotoWithGlass(page);
        await waitForBootstrap(page);
        await openFromSidebar(page, conversationId);
        await expect(
          page
            .getByTestId("assistant-message")
            .last()
            .locator('p.g-d-note[data-testid="partial-synthesis-warning"]'),
        ).toHaveText(sentence);
      });
    }
  });

  test("stopped research shows the stopped partial sentence", async ({
    page,
  }) => {
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setTool(page, "deep-research-toggle", true);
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
    await expect(live).toContainText("You stopped this response.");
    await live.getByTestId("message-actions-overflow").click();
    await expect(page.getByTestId("continue-turn")).toBeVisible();
  });

  test("a paused plan or question is not called a stopped run", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page);
    await expect(page.locator(NOTE)).toHaveCount(0);
    await page.getByTestId("tool-approve").click();
    await answerDone(page, 2);
    await expect(page.locator(NOTE)).toHaveCount(0);
    await reloadIntoConversation(page, await currentChatId(page));
    await expect(page.getByTestId("assistant-message")).toHaveCount(2);
    await expect(page.locator(NOTE)).toHaveCount(0);
  });

  test("clarifying questions take answers before the plan", async ({ page }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await send(
      page,
      "CLARIFY: Who will use this? | Which platforms? DEEP_RESEARCH: alpha topic | beta topic",
    );
    const card = page.getByRole("group", {
      name: "A few questions before the research",
    });
    await expect(card).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(NOTE)).toHaveCount(0);
    const answer = card.getByTestId("plan-clarify-answer-0");
    await expect(answer).toBeFocused();
    const oneLine = (await answer.boundingBox())!.height;
    await answer.fill("Field engineers\nwho are offline for days\non iOS");
    expect((await answer.boundingBox())!.height).toBeGreaterThan(oneLine);
    await card.getByTestId("tool-approve").click();
    await expect(page.getByTestId("plan-approval-detail")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator(NOTE)).toHaveCount(0);
  });

  test("the partial note follows the answer, outside the card", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page, "DEEP_RESEARCH: alpha topic | FAIL_WORKER beta topic");
    await page.getByTestId("tool-approve").click();
    await answerDone(page, 2);
    const finished = page.getByTestId("assistant-message").last();
    const note = finished.locator(NOTE);
    await expect(note).toHaveCount(1);
    await expect(finished.getByTestId("subagent-panel").locator(NOTE)).toHaveCount(
      0,
    );
  });

  test("research reads answer, then partial note, then sources", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page, "DEEP_RESEARCH: alpha topic | FAIL_WORKER beta topic");
    await page.getByTestId("tool-approve").click();
    await answerDone(page, 2);
    const order = async (answerId: string) => {
      const answer = page.getByTestId(answerId);
      await expect(answer).toBeVisible();
      await expect(page.locator(NOTE).last()).toBeVisible();
      await expect(page.getByTestId("sources-panel").last()).toBeVisible();
      return page.evaluate(
        ([text, note, sources]) => {
          const nodes = [text, note, sources].map((selector) =>
            [...document.querySelectorAll(selector!)].at(-1),
          );
          return nodes.every(
            (node, index) =>
              node &&
              (index === 0 ||
                nodes[index - 1]!.compareDocumentPosition(node) ===
                  Node.DOCUMENT_POSITION_FOLLOWING),
          );
        },
        [`[data-testid="${answerId}"]`, NOTE, '[data-testid="sources-panel"]'],
      );
    };
    expect(await order("assistant-answer")).toBe(true);
    await sharePage(page);
    expect(await order("public-assistant-answer")).toBe(true);
  });

  for (const [waiting, prompt] of [
    ["plan", "DEEP_RESEARCH: alpha topic | beta topic"],
    ["questions", "CLARIFY: Who will use this? DEEP_RESEARCH: alpha topic | beta topic"],
  ] as const) {
    test(`waiting on the ${waiting} shows no research card`, async ({ page }) => {
      await start(page);
      await setTool(page, "deep-research-toggle", true);
      await send(page, prompt);
      await expect(page.getByTestId("tool-approve")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("subagent-panel")).toHaveCount(0);
      await page.getByTestId("tool-deny").click();
      await answerDone(page, 2);
      await expect(page.getByTestId("subagent-panel")).toHaveCount(0);
      await reloadIntoConversation(page, await currentChatId(page));
      await expect(page.getByTestId("assistant-message")).toHaveCount(2);
      await expect(page.getByTestId("subagent-panel")).toHaveCount(0);
    });
  }

  test("an approved plan leaves only the run's card, counting workers", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await research(page, 2);
    await expect(page.getByTestId("subagent-panel")).toHaveCount(1);
    await expect(page.getByTestId("subagent-panel-trigger")).toContainText(
      "2 workers",
    );
  });

  for (const [name, width, height] of [
    ["wide", 1280, 800],
    ["phone", 390, 844],
  ] as const) {
    test(`a worker's approval shows in the conversation on ${name}`, async ({
      page,
    }) => {
      await start(page, width, height);
      await setTool(page, "deep-research-toggle", true);
      await pauseOnPlan(page, "DEEP_RESEARCH: TOOL_APPROVE alpha topic | beta topic");
      await page.getByTestId("tool-approve").click();
      const answer = page.getByTestId("assistant-message").last();
      const card = answer.getByTestId("subagent-panel");
      const approve = card.getByTestId("tool-approve");
      const check = async () => {
        await expect(answer).toHaveAttribute("data-status", "awaiting_approval", {
          timeout: 30_000,
        });
        await expect(approve).toBeVisible();
        await expect(card.getByTestId("tool-deny")).toBeVisible();
        // Open the details: the step is waiting, and the buttons stay single.
        await card.getByTestId("subagent-panel-trigger").click();
        await expect(page.getByTestId("subagent-row").first()).toContainText(
          "Needs approval",
        );
        await expect(page.getByTestId("tool-approve")).toHaveCount(1);
        await expect(page.getByTestId("tool-deny")).toHaveCount(1);
      };
      await check();
      // A reload finds the chat again from the list.
      await page.reload();
      await waitForBootstrap(page);
      if (name === "phone") {
        await page.getByRole("button", { name: "Open sidebar" }).click();
      }
      await page.getByTestId("sidebar-conversation-link").first().click();
      await check();
      if (name === "wide") {
        await page.getByRole("button", { name: "Close details" }).click();
      }
      await approve.click();
      await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
        "data-status",
        "done",
        { timeout: 30_000 },
      );
      await expect(page.getByTestId("tool-approve")).toHaveCount(0);
    });
  }

  test("leaving a chat reopened from the list closes its details", async ({
    page,
  }) => {
    await start(page, 1440, 900);
    await send(page, "A chat without sources");
    await answerDone(page, 1);
    await newChat(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await newChat(page);
    const details = page.getByRole("complementary", { name: DETAILS });
    const sources = page.getByTestId("sources-panel").getByRole("button");

    await openChat(page, 0);
    await sources.click();
    await expect(details.getByTestId("source-card").first()).toBeVisible();
    await newChat(page);
    await expect(details).toHaveCount(0);
    await expect(page.getByTestId("source-card")).toHaveCount(0);

    await openChat(page, 0);
    await sources.click();
    await expect(details).toBeVisible();
    await openChat(page, 1);
    await expect(page.locator("aside.g-shell-details")).toHaveCount(0);
  });

  test("leaving a reopened research chat closes Research Details", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await research(page, 2);
    await newChat(page);
    await openChat(page, 0);
    await page.getByTestId("subagent-panel-trigger").last().click();
    const details = page.getByRole("complementary", { name: DETAILS });
    await expect(details.getByTestId("subagent-row").first()).toBeVisible();
    await newChat(page);
    await expect(details).toHaveCount(0);
    await expect(page.getByTestId("subagent-row")).toHaveCount(0);
  });

  test("research in a new chat does not list the last chat's sources", async ({
    page,
  }) => {
    await start(page, 1440, 900);
    await setTool(page, "web-search-toggle", true);
    await send(page, "SECRET-CHAT-A question");
    await answerDone(page, 1);
    await newChat(page);
    await setTool(page, "web-search-toggle", false);
    await setTool(page, "deep-research-toggle", true);
    await research(page, 2);
    await page.getByTestId("subagent-panel-trigger").last().click();
    const details = page.getByRole("complementary", { name: DETAILS });
    await expect(details.getByTestId("subagent-row").first()).toBeVisible();
    await expect(details).not.toContainText("SECRET-CHAT-A");
  });

  test("an older research answer keeps its own sources", async ({ page }) => {
    await start(page, 1440, 900);
    await setTool(page, "deep-research-toggle", true);
    await research(page, 2);
    const trigger = page.getByTestId("subagent-panel-trigger").last();
    const details = page.getByRole("complementary", { name: DETAILS });
    const cards = details.getByTestId("source-card");
    await trigger.click();
    await expect(cards.first()).toBeVisible();
    const own = await cards.allInnerTexts();
    await trigger.click();
    await expect(details).toHaveCount(0);

    await setTool(page, "deep-research-toggle", false);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Kubernetes?");
    await answerDone(page, 3);
    await reloadIntoConversation(page, await currentChatId(page));
    await expect(page.getByTestId("sources-panel")).toHaveCount(2);
    await trigger.click();
    await expect(details.getByTestId("subagent-row").first()).toBeVisible();
    await expect(cards).toHaveText(own, { useInnerText: true });
  });

  test("the panel switches between answers and only its owner is expanded", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await send(page, "What is the latest on Kubernetes?");
    await answerDone(page, 2);
    const first = page.getByTestId("sources-panel").first().getByRole("button");
    const second = page.getByTestId("sources-panel").last().getByRole("button");
    const details = page.getByRole("complementary", { name: DETAILS });

    await second.click();
    await expect(details).toContainText("Kubernetes");
    await expect(second).toHaveAttribute("aria-expanded", "true");
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await first.click();
    await expect(details).toContainText("Playwright");
    await expect(details).not.toContainText("Kubernetes");
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(second).toHaveAttribute("aria-expanded", "false");
    await first.click();
    await expect(details).toHaveCount(0);
  });

  test("a citation keeps Research Details and selects the source", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await setTool(page, "deep-research-toggle", true);
    await research(page, 2);
    // The fake synthesis cites nothing, so add a citation to the saved answer.
    const id = await currentChatId(page);
    await page.route(`**/api/conversations/${id}`, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch();
      const body = (await response.json()) as {
        messages: Array<{ parts: Array<{ type: string; text?: string }> }>;
      };
      const texts = body.messages
        .at(-1)!
        .parts.filter((part) => part.type === "text");
      texts.at(-1)!.text += " See [2].";
      await route.fulfill({ response, json: body });
    });
    await reloadIntoConversation(page, id);
    const finished = page.getByTestId("assistant-message").last();
    await finished.getByTestId("subagent-panel-trigger").click();
    const details = page.getByRole("complementary", { name: DETAILS });
    await expect(details.getByTestId("subagent-row").first()).toBeVisible();
    const citation = finished.getByTestId("citation-marker").first();
    const card = details.locator('[data-source-id="2"]');
    for (let press = 0; press < 2; press += 1) {
      await citation.focus();
      await page.keyboard.press("Enter");
      await expect(card).toBeFocused();
      await expect(card).toHaveAttribute("aria-current", "true");
      await expect(details.getByTestId("subagent-row").first()).toBeVisible();
    }
  });

  test("a running research card collapses and stays collapsed", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(
      page,
      "DEEP_RESEARCH: HOLD_WORKER alpha topic | HOLD_WORKER beta topic",
    );
    await page.getByTestId("tool-approve").click();
    const trigger = page.getByTestId("subagent-panel-trigger").last();
    await expect(trigger).toContainText("running", { timeout: 15_000 });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("subagent-row")).toHaveCount(0);
    await page.getByRole("button", { name: "Stop generating" }).click();
  });

  test("share citations focus their own answer's source every time", async ({
    page,
  }) => {
    await start(page, 1440, 900);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await send(page, "What is the latest on Kubernetes?");
    await answerDone(page, 2);
    await sharePage(page);

    const answers = page.getByTestId("public-assistant-message");
    const markers = page.getByTestId("citation-marker");
    await expect(markers.first()).toBeVisible();
    for (const [index, topic] of [
      [0, "Playwright"],
      [1, "Kubernetes"],
    ] as const) {
      const citation = answers.nth(index).getByTestId("citation-marker").first();
      for (let press = 0; press < 2; press += 1) {
        await citation.focus();
        await page.keyboard.press("Enter");
        const focused = page.locator('[data-testid="source-card"]:focus');
        await expect(focused).toContainText(topic);
        await page.keyboard.press("Escape");
        await expect(citation).toBeFocused();
      }
    }
  });

  test("phone sheet is titled with its source count", async ({ page }) => {
    await start(page, 390, 844);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await page.getByTestId("sources-panel").getByRole("button").click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toHaveAccessibleName(/^\d+ Sources$/);
    await expect(sheet.getByRole("heading", { name: /Sources/ })).toHaveCount(1);
  });

  test("regenerating the owning answer closes its sources", async ({ page }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await page.getByTestId("sources-panel").getByRole("button").click();
    const details = page.getByRole("complementary", { name: DETAILS });
    await expect(details.getByTestId("source-card").first()).toBeVisible();
    await regenerate(page);
    await expect(details).toHaveCount(0);
  });

  test("sources opened while streaming stay with the finished answer", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "SLOW: what is the latest on Playwright?");
    const answer = page.getByTestId("assistant-message");
    const trigger = page.getByTestId("sources-panel").getByRole("button");
    await trigger.click();
    await expect(answer).toHaveAttribute("data-status", "streaming");
    await answerDone(page, 1);
    // The saved id replaces the streaming one.
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(
      page
        .getByRole("complementary", { name: DETAILS })
        .getByTestId("source-card")
        .first(),
    ).toBeVisible();
    await trigger.click();
    await expect(page.locator("aside.g-shell-details")).toHaveCount(0);
  });

  async function openSourcesInLongChat(page: Page) {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await makeLong(page);
    await scrollThread(page, "bottom");
    const trigger = page.getByTestId("sources-panel").getByRole("button").last();
    const details = page.getByRole("complementary", { name: DETAILS });
    await trigger.click();
    await expect(details.getByTestId("source-card").first()).toBeVisible();
    const open = page.locator('.g-d-srcs[aria-expanded="true"]');
    return { trigger, details, open };
  }

  test("a long chat keeps scrolled-away sources", async ({ page }) => {
    const { details, open } = await openSourcesInLongChat(page);

    await scrollThread(page, "top");
    await expect(open).toHaveCount(0);
    await expect(details.getByTestId("source-card").first()).toBeVisible();
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(page.getByTestId("composer-textarea")).toBeFocused();
  });

  test("a long chat marks reopened sources after scrolling back", async ({ page }) => {
    const { trigger, details, open } = await openSourcesInLongChat(page);
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(details).toHaveCount(0);

    await trigger.click();
    await scrollThread(page, "top");
    await scrollThread(page, "bottom");
    await expect(open).toHaveCount(1);
  });

  test("a long chat of approved plans scrolls without jumping", async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await research(page, 2);
    await makeLong(page);
    await scrollThread(page, "bottom");
    // A row off screen is measured too, so it must not stand at a placeholder
    // height. WebKit can loop on the difference.
    const placeholders = await page
      .getByTestId("message-list-row")
      .evaluateAll(
        (rows) =>
          rows.filter((row) => {
            const height = row.getBoundingClientRect().height;
            const content = row.firstElementChild!.getBoundingClientRect().height;
            return height > 0 && Math.abs(height - content) > 1;
          }).length,
      );
    expect(placeholders).toBe(0);
    // Once up to measure the rows, then back down.
    await worstShift(page, "top");
    // Rows are spaced 16 or 32 px and summed as 24, so 8 px is expected.
    expect(await worstShift(page, "bottom")).toBeLessThanOrEqual(16);
    expect(errors.filter((each) => each.includes("update depth"))).toEqual([]);
  });

  test("a long chat drops the sources of a replaced answer", async ({ page }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await makeLong(page);
    await scrollThread(page, "bottom");
    const details = page.getByRole("complementary", { name: DETAILS });
    await page.getByTestId("sources-panel").getByRole("button").last().click();
    await expect(details.getByTestId("source-card").first()).toBeVisible();
    await regenerate(page);
    await expect(details).toHaveCount(0);
  });

  test("focus follows the answer that owns the panel", async ({ page }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await send(page, "What is the latest on Kubernetes?");
    await answerDone(page, 2);
    const first = page.getByTestId("sources-panel").first().getByRole("button");
    const second = page.getByTestId("sources-panel").last().getByRole("button");
    await first.click();
    await second.click();
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(second).toBeFocused();

    // Both answers cite [1]. Escape returns to the one that was pressed.
    const citation = page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("citation-marker")
      .first();
    await citation.focus();
    await page.keyboard.press("Enter");
    const focused = page.locator('[data-testid="source-card"]:focus');
    await expect(focused).toContainText("Kubernetes");
    await page.keyboard.press("Escape");
    await expect(citation).toBeFocused();
  });

  test("research without sources leaves no empty drawer on a phone", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    const id = await (async () => {
      await research(page, 2);
      return currentChatId(page);
    })();
    await page.route(`**/api/conversations/${id}`, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch();
      const body = (await response.json()) as {
        messages: Array<{ parts?: Array<{ type: string }> }>;
      };
      for (const message of body.messages) {
        message.parts = message.parts?.filter((part) => part.type !== "sources");
      }
      await route.fulfill({ response, json: body });
    });
    await reloadIntoConversation(page, id);
    await expect(page.getByTestId("sources-panel")).toHaveCount(0);
    await page.getByTestId("subagent-panel-trigger").last().click();
    await expect(
      page.getByRole("complementary", { name: DETAILS }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("subagent-panel-trigger").last()).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("chat citations focus their own answer's source", async ({ page }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await send(page, "What is the latest on Kubernetes?");
    await answerDone(page, 2);
    const answers = page.getByTestId("assistant-message");
    const first = answers.first().getByTestId("citation-marker").first();
    const second = answers.last().getByTestId("citation-marker").first();
    const focused = page.locator('[data-testid="source-card"]:focus');

    // Both cite [1]. The first press must not decide where the second goes.
    await first.click();
    await expect(focused).toContainText("Playwright");
    await second.click();
    await expect(focused).toContainText("Kubernetes");
    // The panel asks for focus again on the next frame. Let that happen first,
    // or it takes focus back from the citation.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await page.keyboard.press("Escape");
    await expect(second).toBeFocused();
    await second.click();
    await expect(focused).toContainText("Kubernetes");
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(second).toBeFocused();
  });

  // The card of an answered plan or question, and the row that only held it.
  const planCard = (page: Page) =>
    page.getByTestId("plan-approval-detail").or(page.getByTestId("plan-clarify-detail"));
  const gateRow = (page: Page) =>
    page.getByTestId("assistant-message").filter({
      has: page.getByTestId("plan-gate-note"),
    });

  for (const [decision, button] of [
    ["approved", "tool-approve"],
    ["declined", "tool-deny"],
  ] as const) {
    test(`an ${decision} plan's card leaves, live, reopened and shared`, async ({
      page,
    }) => {
      await start(page);
      await setTool(page, "deep-research-toggle", true);
      await setTool(page, "web-search-toggle", true);
      await pauseOnPlan(page);
      await page.getByTestId(button).click();
      await answerDone(page, 2);
      const gone = async () => {
        await expect(planCard(page)).toHaveCount(0);
        await expect(gateRow(page)).toHaveCount(1);
        // Hidden with its actions and its space.
        await expect(gateRow(page)).toBeHidden();
        const rows = page.getByTestId("message-list-row");
        expect(await rows.nth(1).boundingBox()).toBeNull();
      };
      await gone();
      await reloadIntoConversation(page, await currentChatId(page));
      await expect(page.getByTestId("assistant-message")).toHaveCount(2);
      await gone();
      await sharePage(page);
      const answers = page.getByTestId("public-assistant-message");
      await expect(answers).toHaveCount(2);
      await expect(planCard(page)).toHaveCount(0);
      await expect(answers.first()).toBeHidden();
      await expect(answers.last()).toBeVisible();
    });
  }

  test("answered questions leave only the plan that follows", async ({ page }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await send(page, "CLARIFY: Who will use this? DEEP_RESEARCH: alpha topic | beta topic");
    await page.getByTestId("tool-approve").click();
    await expect(page.getByTestId("plan-approval-detail")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("plan-clarify-detail")).toHaveCount(0);
    await expect(gateRow(page)).toBeHidden();
  });

  test("a plan message with something else to say keeps it", async ({ page }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await research(page, 2);
    const id = await currentChatId(page);
    await page.route(`**/api/conversations/${id}`, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch();
      const body = (await response.json()) as {
        messages: Array<{ role: string; parts: Array<{ type: string; text?: string }> }>;
      };
      const paused = body.messages.find((message) => message.role === "assistant")!;
      paused.parts.push({ type: "text", text: "A note before the research." });
      await route.fulfill({ response, json: body });
    });
    await reloadIntoConversation(page, id);
    const paused = page.getByTestId("assistant-message").first();
    await expect(paused).toContainText("A note before the research.");
    await expect(paused.getByRole("button", { name: "Copy" })).toBeAttached();
    await expect(planCard(page)).toHaveCount(0);
    await expect(page.getByTestId("plan-gate-note")).toHaveCount(0);
  });

  test("the wait shows a typing answer, and a failure brings the card back", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page);
    let fail!: () => void;
    const held = new Promise<void>((done) => {
      fail = done;
    });
    await page.route("**/api/conversations/*/messages", async (route) => {
      await held;
      await route.fulfill({ status: 500, body: "{}" });
    });
    await page.getByTestId("tool-approve").click();
    await expect(page.getByTestId("typing-indicator")).toBeVisible();
    await expect(planCard(page)).toHaveCount(0);
    await expect(gateRow(page)).toBeHidden();
    fail();
    await expect(page.getByTestId("plan-approval-detail")).toBeVisible();
    await expect(page.getByTestId("tool-approve")).toBeEnabled();
    await expect(page.getByTestId("assistant-message")).toHaveCount(2);
  });

  test("stopping before anything arrives keeps a line, not a blank", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page);
    await page.route("**/api/conversations/*/messages", () => {
      // Never answered: Stop ends it.
    });
    await page.getByTestId("tool-approve").click();
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(page.getByTestId("plan-gate-note")).toHaveText("Plan approved.");
  });

  test("approving by keyboard leaves focus on the answer that follows", async ({
    page,
  }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page, "DEEP_RESEARCH: TOOL_APPROVE alpha topic | beta topic");
    await page.getByTestId("tool-approve").focus();
    await page.keyboard.press("Enter");
    const next = page.getByTestId("assistant-message").last();
    await expect(next).toHaveAttribute("data-status", "awaiting_approval", {
      timeout: 30_000,
    });
    // The streaming bubble has been swapped for the saved answer by now.
    await expect(next).toBeFocused();
    // The next thing to do is in reach.
    for (let presses = 0; presses < 6; presses += 1) {
      await page.keyboard.press("Tab");
      const onButton = await page.evaluate(
        () => document.activeElement?.getAttribute("data-testid") === "tool-approve",
      );
      if (onButton) break;
    }
    await expect(page.getByTestId("tool-approve")).toBeFocused();
  });

  test("questions do not take focus from someone typing", async ({ page }) => {
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    let release!: () => void;
    const held = new Promise<void>((done) => {
      release = done;
    });
    await page.route("**/api/conversations/*/messages", async (route) => {
      await held;
      await route.continue();
    });
    await send(page, "CLARIFY: Who will use this? DEEP_RESEARCH: alpha topic | beta topic");
    const composer = page.getByTestId("composer-textarea");
    await composer.click();
    await page.keyboard.type("half a thought");
    release();
    await expect(page.getByTestId("plan-clarify-answer-0")).toBeVisible({
      timeout: 20_000,
    });
    await page.keyboard.type(" more");
    await expect(composer).toBeFocused();
    await expect(composer).toHaveValue("half a thought more");
  });

  for (const [name, width, height, size] of [
    ["wide", 1280, 800, "14px"],
    ["phone", 390, 844, "16px"],
  ] as const) {
    test(`questions use the callout size on ${name}`, async ({ page }) => {
      await start(page, width, height);
      await setTool(page, "deep-research-toggle", true);
      await send(page, "CLARIFY: Who will use this? DEEP_RESEARCH: alpha topic | beta topic");
      await expect(page.getByText("Who will use this?", { exact: true })).toHaveCSS(
        "font-size",
        size,
        { timeout: 20_000 },
      );
    });
  }

  test("a running cost is an estimate, in a card of the design's height", async ({
    page,
  }) => {
    // The held worker reports after about 30 s.
    test.setTimeout(90_000);
    await start(page);
    await setTool(page, "deep-research-toggle", true);
    await pauseOnPlan(page, "DEEP_RESEARCH: HOLD_WORKER alpha topic | beta topic");
    await page.getByTestId("tool-approve").click();
    const card = page.getByTestId("subagent-panel").last();
    await expect(card).toContainText("running", { timeout: 20_000 });
    // WebKit can sit on the newest events until the next 15 s ping.
    await expect(card).toContainText(/Est\. \$[\d.]+ of/, { timeout: 25_000 });
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 60_000 },
    );
    await expect(card).not.toContainText("Est.");
    const trigger = card.getByTestId("subagent-panel-trigger");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    // 16 + 34 − 12 + 8 + 6 + 6 + 16 (one cost line) + 16, as in the design.
    await expect.poll(async () => (await card.boundingBox())!.height).toBe(90);
  });

  test("a shared page keeps one chosen source", async ({ page }) => {
    await start(page);
    await setTool(page, "web-search-toggle", true);
    await send(page, "What is the latest on Playwright?");
    await answerDone(page, 1);
    await send(page, "What is the latest on Kubernetes?");
    await answerDone(page, 2);
    await sharePage(page);
    const answers = page.getByTestId("public-assistant-message");
    const chosen = page.locator('[data-testid="source-card"][aria-current="true"]');
    for (const [index, topic] of [
      [0, "Playwright"],
      [1, "Kubernetes"],
      [0, "Playwright"],
    ] as const) {
      await answers.nth(index).getByTestId("citation-marker").first().focus();
      await page.keyboard.press("Enter");
      await expect(chosen).toHaveCount(1);
      await expect(chosen).toContainText(topic);
    }
  });
});
