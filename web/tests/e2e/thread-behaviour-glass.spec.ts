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
  await page.getByTestId("composer-textarea").fill(text);
  await page.getByTestId("composer-send").click();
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
    expect(top).toBeLessThan(-20);
  });
});

test.describe("thread behaviour with the glass flag on", () => {
  test("tools turn off after one message and a new chat restores the saved default", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    const preference = page.waitForResponse(
      (response) =>
        response.url().includes("/api/preferences") &&
        response.request().method() === "PUT" &&
        response.ok(),
    );
    await setWebSearch(page, true);
    await preference;
    await send(page, "Hello from the glass flag");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(false);

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    expect(await searchIsOn(page)).toBe(true);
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
});
