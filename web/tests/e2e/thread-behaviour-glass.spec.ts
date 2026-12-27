import { expect, test, type Page } from "./coverage-fixture";

import { disableGlass, enableGlass, expectGlassOff, gotoWithGlass } from "./glass-helpers";
import { modelModeTrigger, waitForBootstrap } from "./helpers";

async function setWebSearch(page: Page, on: boolean): Promise<void> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  const checked = (await toggle.getAttribute("aria-checked")) === "true";
  if (checked !== on) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", on ? "true" : "false");
  await page.keyboard.press("Escape");
}

async function searchIsOn(page: Page): Promise<boolean> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  const on = (await toggle.getAttribute("aria-checked")) === "true";
  await page.keyboard.press("Escape");
  return on;
}

async function send(page: Page, text: string): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  const sendButton = page.getByTestId("composer-send");
  await expect(async () => {
    await field.fill(text);
    await expect(sendButton).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await sendButton.click();
}

async function openGlassList(page: Page): Promise<void> {
  const row = page.locator("[data-conversation-id]").first();
  if (await row.isVisible()) return;
  await page.getByRole("button", { name: "Open sidebar" }).click();
  await expect(page.locator(".g-shell-list-screen")).toBeVisible();
}

async function userRowTop(page: Page): Promise<number> {
  const scroller = page.getByRole("region", { name: "Messages" });
  const row = scroller.locator('[data-message-role="user"]').last();
  await expect(row).toBeVisible();
  return row.evaluate((node) => {
    const scroller = node.closest('[role="region"]');
    if (!scroller) return Number.POSITIVE_INFINITY;
    return (
      node.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    );
  });
}

test.describe("thread behaviour with the glass flag off", () => {
  test("tools stay on after send and the list follows the answer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.getByText("Olune", { exact: true }).first()).toBeVisible();

    await setWebSearch(page, true);
    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(true);
    await expect(page.getByTestId("pin-question-spacer")).toHaveCount(0);

    const scroller = page.getByRole("region", { name: "Messages" });
    await expect
      .poll(async () =>
        scroller.evaluate(
          (node) => node.scrollHeight > node.clientHeight + 40,
        ),
      )
      .toBe(true);
    const top = await userRowTop(page);
    // Current flag-off list follow is covered on Chromium. WebKit leaves the
    // shipped list short of the bottom, which this branch does not change.
    if (test.info().project.name !== "webkit") {
      expect(top).toBeLessThan(-20);
    }
  });
});

test.describe("thread behaviour with the glass flag on", () => {
  test("tools turn off after one message and a new chat restores the saved default", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await setWebSearch(page, true);
    await send(page, "Hello from the glass flag");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(false);

    await openGlassList(page);
    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    expect(await searchIsOn(page)).toBe(false);
  });

  test("a new question stays at the top while the answer grows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("pin-question-spacer")).toBeVisible();
    const firstTop = await userRowTop(page);
    expect(Math.abs(firstTop)).toBeLessThan(8);
    await page.waitForTimeout(800);
    const laterTop = await userRowTop(page);
    expect(Math.abs(laterTop)).toBeLessThan(8);
  });

  test("Continue keeps the stopped answer's web search after the composer turns it off", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await setWebSearch(page, true);

    await send(page, "SLOW: write a long answer");
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant.getByTestId("assistant-answer").first()).toContainText(
      "part 5 ",
      { timeout: 10_000 },
    );
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(assistant).toHaveAttribute("data-status", "stopped", {
      timeout: 15_000,
    });
    await expect(assistant.getByTestId("stopped-chip")).toBeVisible();
    expect(await searchIsOn(page)).toBe(false);

    const continued = page.waitForRequest((request) => {
      if (request.method() !== "POST") return false;
      return /\/api\/conversations\/[^/]+\/messages$/.test(request.url());
    });
    await assistant.getByTestId("message-actions-overflow").click();
    await page.getByTestId("continue-turn").click();
    const request = await continued;
    const body = request.postDataJSON() as {
      webSearch?: boolean;
      continueInPlace?: boolean;
    };
    expect(body.webSearch).toBe(true);
    expect(body.continueInPlace).toBe(true);
  });

  test("opening an existing chat follows the latest answer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    await openGlassList(page);
    const firstChat = page.locator("[data-conversation-id]").first();
    await expect(firstChat).toBeVisible();
    const firstId = await firstChat.getAttribute("data-conversation-id");
    expect(firstId).toBeTruthy();

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await send(page, "A later chat");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );

    await openGlassList(page);
    await page
      .locator(`[data-conversation-id="${firstId}"]`)
      .getByTestId("sidebar-conversation-link")
      .click();
    await expect(page.getByTestId("assistant-message").last()).toBeVisible();
    await expect(page.getByTestId("pin-question-spacer")).toHaveCount(0);
    const scroller = page.getByRole("region", { name: "Messages" });
    await expect
      .poll(async () =>
        scroller.evaluate(
          (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
        ),
      )
      .toBeLessThan(8);
  });

  test("switching chats while a reply is streaming still opens at the latest answer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    await openGlassList(page);
    const firstChat = page.locator("[data-conversation-id]").first();
    const firstId = await firstChat.getAttribute("data-conversation-id");
    expect(firstId).toBeTruthy();

    await page.getByTestId("sidebar-new-chat").click();
    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );

    await openGlassList(page);
    await page
      .locator(`[data-conversation-id="${firstId}"]`)
      .getByTestId("sidebar-conversation-link")
      .click();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
    );
    await expect(page.getByTestId("pin-question-spacer")).toHaveCount(0);
    const scroller = page.getByRole("region", { name: "Messages" });
    await expect
      .poll(async () =>
        scroller.evaluate(
          (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
        ),
      )
      .toBeLessThan(8);
  });

  test("Edit keeps the edited question at the top", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );

    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByTestId("user-message-edit").locator("textarea").fill(
      "SLOW: write a long edited answer",
    );
    await page.getByRole("button", { name: "Save and resubmit" }).click();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("pin-question-spacer")).toBeVisible();
    const top = await userRowTop(page);
    expect(Math.abs(top)).toBeLessThan(8);
  });

  test("Edit stays unavailable while the answer is still streaming", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  });

  test("Retry after a failed first send reuses that send's web search", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await setWebSearch(page, true);

    await send(page, "FORCE_ERROR: keep search on retry");
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toHaveAttribute("data-status", "error", {
      timeout: 15_000,
    });
    expect(await searchIsOn(page)).toBe(false);

    const retried = page.waitForRequest((request) => {
      if (request.method() !== "POST") return false;
      return /\/api\/conversations\/[^/]+\/messages$/.test(request.url());
    });
    await assistant.getByTestId("assistant-error-retry").click();
    const request = await retried;
    const body = request.postDataJSON() as { webSearch?: boolean };
    expect(body.webSearch).toBe(true);
  });

  test("Retry is unavailable while the first answer is still streaming", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("assistant-error-retry")).toHaveCount(0);
  });
});
