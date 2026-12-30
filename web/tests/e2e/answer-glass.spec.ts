import { expect, test, type Page } from "./coverage-fixture";

import {
  gotoWithGlass,
  setGlassToolToggle,
  waitForGlassAreas,
} from "./glass-helpers";
import {
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";
import { BE_URL } from "./shared-config";

async function sendAndSettle(page: Page, prompt: string) {
  const field = page.getByTestId("composer-textarea");
  await field.fill(prompt);
  const send = page.getByTestId("composer-send");
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page.getByTestId("user-message-text").last()).toBeVisible({
    timeout: 15_000,
  });
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
  return assistant;
}

async function sendAndFail(page: Page, prompt: string) {
  const field = page.getByTestId("composer-textarea");
  await field.fill(prompt);
  const send = page.getByTestId("composer-send");
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page.getByTestId("user-message-text").last()).toBeVisible({
    timeout: 15_000,
  });
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toHaveAttribute("data-status", "error", {
    timeout: 20_000,
  });
  return assistant;
}

async function rewriteAnswer(
  page: Page,
  marker: string,
  answer: string,
): Promise<void> {
  await page.route(`${BE_URL}/api/conversations/*/messages`, async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || !(req.postData() ?? "").includes(marker)) {
      await route.fallback();
      return;
    }
    const resp = await route.fetch();
    const frames = (await resp.text()).replace(/\r\n/g, "\n").split(/\n\n/);
    const kept = frames.filter((frame) => !/^event: answer_delta/m.test(frame));
    const at = kept.findIndex((frame) => /^event: terminal/m.test(frame));
    const delta = `event: answer_delta\ndata: ${JSON.stringify({ text: answer })}`;
    if (at >= 0) kept.splice(at, 0, delta);
    else kept.push(delta);
    await route.fulfill({ response: resp, body: kept.join("\n\n") });
  });
}

async function enableWebSearch(page: Page): Promise<void> {
  await setGlassToolToggle(page, "web-search-toggle", true);
  await expect(page.getByTestId("web-search-toggle")).toBeHidden();
}

async function openMemory(page: Page): Promise<void> {
  await waitForGlassAreas(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByTestId("open-memory-button").click();
  await expect(page.getByTestId("memory-dialog")).toBeVisible();
}

test.describe("glass answer content", () => {
  test("pressing a follow-up sends that question", async ({ page }) => {
    await rewriteAnswer(
      page,
      "FOLLOW_ASK",
      "Here is the short answer.\nWould you like a worked example?",
    );
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const assistant = await sendAndSettle(page, "FOLLOW_ASK: ask at the end");
    const chip = assistant.getByTestId("follow-up-chip");
    await expect(chip).toHaveText("Would you like a worked example?");
    await expect(
      page.getByRole("group", { name: "Suggested follow-ups" }),
    ).toBeVisible();
    await chip.click();
    await expect(page.getByTestId("user-message-text").last()).toHaveText(
      "Would you like a worked example?",
    );
  });

  test("a Chinese question mark still offers a follow-up", async ({ page }) => {
    await rewriteAnswer(page, "FOLLOW_CJK", "这是答案。\n要不要看一个例子？");
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    // Until the glass answer is in, the old one offers its two general
    // follow-ups, which do not read a Chinese question mark.
    await waitForGlassAreas(page);
    const assistant = await sendAndSettle(page, "FOLLOW_CJK: chinese ask");
    await expect(assistant.getByTestId("follow-up-chip")).toHaveText(
      "要不要看一个例子？",
    );
  });

  test("an answer with no question shows no follow-ups", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const assistant = await sendAndSettle(page, "NO_REASONING: plain prose only");
    await expect(assistant.getByTestId("follow-up-chips")).toHaveCount(0);
  });

  test("a citation shows the number and keeps its name", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    const assistant = await sendAndSettle(page, "cite these sources");
    const citation = assistant.getByTestId("citation-marker").first();
    await expect(citation).toBeVisible();
    await expect(citation).toHaveText("1");
    await expect(citation).toHaveAttribute("aria-label", "Jump to source 1");
    const box = await citation.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(20);
    expect(box!.height).toBeGreaterThanOrEqual(20);
  });

  test("the work line holds reasoning and search detail", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    const assistant = await sendAndSettle(page, "What is the latest on Playwright?");
    const work = assistant.getByTestId("answer-work-line");
    await expect(work).toBeVisible();
    await expect(work).toContainText("search");
    await expect(
      page.locator('[data-glass-mount="web-search-panel-glass"]').first(),
    ).toBeAttached();
    await work.click();
    await expect(assistant.getByTestId("reasoning-panel")).toBeVisible();
    await expect(
      assistant.getByTestId("reasoning-panel").getByTestId("web-search-panel"),
    ).toBeVisible();
  });

  test("a partial research answer uses separate sentences", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setGlassToolToggle(page, "deep-research-toggle", true);

    await page.getByTestId("composer-textarea").fill(
      "DEEP_RESEARCH: alpha topic | FAIL_WORKER beta topic",
    );
    await page.getByTestId("composer-send").click();
    const paused = page.getByTestId("assistant-message").last();
    await expect(paused.getByTestId("tool-approve")).toBeVisible({
      timeout: 15_000,
    });
    await paused.getByTestId("tool-approve").click();
    await expect(paused).toHaveAttribute("data-status", "done", {
      timeout: 30_000,
    });
    await expect(paused.getByTestId("partial-synthesis-warning")).toHaveText(
      "Partial answer. 1 worker failed.",
    );
  });

  test("a failed search shows the ungrounded line", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    const assistant = await sendAndSettle(page, "FAIL_SEARCH: backend down");
    await expect(assistant.getByTestId("ungrounded-marker")).toHaveText(
      "Answered without live sources.",
    );
  });

  test("memory used here keeps its name and opens Memory", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openMemory(page);
    const dialog = page.getByTestId("memory-dialog");
    await dialog.getByTestId("memory-enabled-switch").click();
    await page.getByTestId("memory-add-button").click();
    await page.getByTestId("memory-add-input").click();
    await page.getByTestId("memory-add-input").fill("I am a pilot.");
    await page.getByTestId("memory-add-button").click();
    await expect(
      dialog.getByTestId("memory-list").getByText("I am a pilot.", {
        exact: true,
      }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("memory-dialog")).toHaveCount(0);

    const assistant = await sendAndSettle(page, "Where am I based?");
    const chip = assistant.getByTestId("memory-used-chip");
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAccessibleName(
      "Memory used here · 1 fact. Open memory manager.",
    );
    await chip.click();
    await expect(page.getByTestId("memory-dialog")).toBeVisible();
  });

  test("rich markdown keeps code, tables and mixed text readable", async ({
    page,
  }) => {
    await rewriteAnswer(
      page,
      "RICH_GLASS",
      [
        "价格是 $5, and the formula is $x^2$.",
        "",
        "| Name | Value |",
        "| --- | --- |",
        "| Alpha | 1 |",
        "",
        "```python",
        'print("hello")',
        "```",
        "",
        "- first item",
        "- second item",
      ].join("\n"),
    );
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const assistant = await sendAndSettle(page, "RICH_GLASS: mixed answer");
    await expect(assistant.locator(".chat-md")).toContainText("价格是");
    await expect(assistant.locator("table")).toBeVisible();
    await expect(assistant.locator('[data-streamdown="code-block"]')).toBeVisible();
  });

  test("display math written as $$ or brackets renders", async ({ page }) => {
    await rewriteAnswer(
      page,
      "MATH_DD",
      "Above the formula.\n\nThe formula is $$x^2+y^2=z^2$$.",
    );
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const dollars = await sendAndSettle(page, "MATH_DD: display dollars");
    await expect(dollars.locator(".katex").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(dollars.locator(".chat-md")).not.toContainText("$$");

    await rewriteAnswer(
      page,
      "MATH_BR",
      "Above the formula.\n\nThe formula is \\[x^2+y^2=z^2\\].",
    );
    const brackets = await sendAndSettle(page, "MATH_BR: display brackets");
    await expect(brackets.locator(".katex").first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test("a dollar formula still renders", async ({ page }) => {
    await rewriteAnswer(page, "MATH_IN", "The formula is $x^2+y^2=z^2$.");
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const assistant = await sendAndSettle(page, "MATH_IN: inline dollars");
    await expect(assistant.locator(".katex").first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test("late math leaves the paragraph above in place", async ({ page }) => {
    await page.route("**/*", async (route) => {
      const url = route.request().url();
      if (url.includes("katex") || url.includes("math-plugin")) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
      await route.continue();
    });
    await rewriteAnswer(
      page,
      "MATH_LATE",
      "Above the formula.\n\nThe formula is $$x^2+y^2=z^2$$.",
    );
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("MATH_LATE: delayed math");
    await page.getByTestId("composer-send").click();
    const assistant = page.getByTestId("assistant-message").last();
    const above = assistant.getByText("Above the formula.");
    await expect(above).toBeVisible({ timeout: 20_000 });
    await expect(assistant.locator(".katex")).toHaveCount(0);
    const before = await above.boundingBox();
    expect(before).not.toBeNull();
    await expect(assistant.locator(".katex").first()).toBeVisible({
      timeout: 15_000,
    });
    const after = await above.boundingBox();
    expect(after).not.toBeNull();
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(2);
  });

  test("a provider error uses the prototype note", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const assistant = await sendAndFail(page, "FORCE_ERROR: stop midway");
    const note = assistant.getByTestId("assistant-error");
    await expect(note).toBeVisible();
    await expect(note).toHaveAttribute("role", "alert");
    await expect(note.getByText("Message couldn't finish")).toBeVisible();
    await expect(note.getByTestId("assistant-error-retry")).toHaveText(
      "Try Again",
    );
    await expect(note.getByTestId("assistant-error-status")).toHaveText(
      "Check Status",
    );
    await expect(note.locator(".g-note-btn").first()).toBeVisible();
  });

  test("a busy model is named, with no wait on Try Again", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const assistant = await sendAndFail(page, "FORCE_RATE_LIMIT: wait");
    const note = assistant.getByTestId("assistant-error");
    await expect(
      note.getByText("V4.1 Flash isn't available right now"),
    ).toBeVisible();
    await expect(note.getByText("Rate limited")).toHaveCount(0);
    await expect(note.getByTestId("assistant-error-retry")).toHaveText(
      "Try Again",
    );
    await expect(note.getByTestId("assistant-error-retry")).toBeEnabled();
  });

  test("a rate limit puts the wait on Try Again", async ({ page }) => {
    // The app's own limiter still answers with a wait.
    await page.route(`${BE_URL}/api/conversations/*/messages`, async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({
          code: "RATE_LIMITED",
          severity: "warning",
          title: "Rate limited",
          body: "Too many requests.",
          retryAfterMs: 4200,
        }),
      });
    });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const assistant = await sendAndFail(page, "wait");
    const note = assistant.getByTestId("assistant-error");
    await expect(note.getByText("Rate limited")).toBeVisible();
    await expect(
      note.getByText("The model provider is limiting requests right now."),
    ).toBeVisible();
    const retry = note.getByTestId("assistant-error-retry");
    await expect(retry).toHaveText(/Try Again in \d+ s/);
    await expect(retry).toBeDisabled();
    await expect(retry).toHaveText("Try Again", { timeout: 8_000 });
    await expect(retry).toBeEnabled();
  });

  test("a safety block uses the prototype note", async ({ page }) => {
    await page.route(`${BE_URL}/api/conversations/*/messages`, async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "SAFETY_BLOCKED",
            severity: "warning",
            title: "Message blocked",
            body: "The message could not be sent because it matched a configured safety rule.",
            meta: { reasonCode: "configured_blocklist", source: "message" },
          },
        }),
      });
    });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("blocked phrase");
    await page.getByTestId("composer-send").click();
    const note = page.getByTestId("assistant-error");
    await expect(note).toBeVisible({ timeout: 15_000 });
    await expect(note.getByText("We couldn't send this")).toBeVisible();
    await expect(
      note.getByText(
        "Your message matched a content safety rule. You can edit it and try again, or ask us to review this decision.",
      ),
    ).toBeVisible();
    await expect(note.getByTestId("assistant-error-retry")).toHaveCount(0);
    await expect(note.getByTestId("assistant-error-edit")).toHaveText(
      "Edit Message",
    );
    await expect(note.getByTestId("safety-request-review")).toHaveText(
      "Request Review",
    );
    await note.getByTestId("assistant-error-edit").click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "blocked phrase",
    );
  });

  test("Enter on a citation focuses the source card", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);
    const assistant = await sendAndSettle(page, "cite these sources");
    const citation = assistant.getByTestId("citation-marker").first();
    await expect(citation).toBeVisible();
    await citation.focus();
    await expect(citation).toBeFocused();
    await page.keyboard.press("Enter");
    const card = page.locator('[data-testid="source-card"]').first();
    await expect(card).toBeFocused({ timeout: 5_000 });
    await page.keyboard.press("Escape");
    await expect(citation).toBeFocused();
  });
});
