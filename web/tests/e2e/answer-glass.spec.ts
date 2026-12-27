import { expect, test, type Page } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import {
  modelModeTrigger,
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
  await modelModeTrigger(page).click();
  const advanced = page.getByTestId("picker-advanced");
  if (await advanced.isVisible()) {
    await advanced.click();
  }
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  if ((await toggle.getAttribute("aria-checked")) !== "true") {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
}

async function openMemory(page: Page): Promise<void> {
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
    await modelModeTrigger(page).click();
    const research = page.getByTestId("deep-research-toggle");
    await expect(research).toBeVisible({ timeout: 5_000 });
    await research.click();
    await expect(research).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");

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
    await dialog.getByTestId("memory-add-input").fill("I am a pilot.");
    await dialog.getByTestId("memory-add-button").click();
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
});
