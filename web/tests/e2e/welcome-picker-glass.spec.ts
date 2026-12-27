import { expect, test, type Page } from "./coverage-fixture";

import { disableGlass, enableGlass, expectGlassOff, gotoWithGlass } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

async function waitForWelcomeGlass(page: Page): Promise<void> {
  await expect(
    page.locator('[data-glass-mount="welcome-screen-glass"]'),
  ).toBeAttached({ timeout: 15_000 });
}

async function startTemporaryChat(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
}

test.describe("glass new chat and model picker", () => {
  test("flag off keeps the current welcome and picker", async ({ page }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.locator("[data-glass-mount]")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Got an idea/ })).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Suggested prompts" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Connect your API key/ }),
    ).toBeVisible();
    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await expect(page.getByTestId("picker-advanced")).toBeVisible();
  });

  test("flag on shows the greeting, notice, and no suggestions", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Suggested prompts" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Connect your API key/ }),
    ).toHaveCount(0);
    await expect(page.locator(".g-welcome-bell")).toHaveCount(1);
  });

  test("the AI notice stays on a later new chat", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();

    await page.getByTestId("composer-textarea").fill("Keep the notice");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await expect(page.getByTestId("ai-interaction-disclosure")).toHaveCount(0);

    await page.getByTestId("sidebar-new-chat").click();
    await waitForWelcomeGlass(page);
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();
  });

  test("the picker title is Model", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await expect(page.getByRole("heading", { name: "Model" })).toBeVisible();
    await expect(page.getByText("Model and reasoning")).toHaveCount(0);
    await expect(page.getByTestId("picker-advanced")).toHaveCount(0);
    await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);
    await expect(page.getByTestId("json-mode-toggle")).toHaveCount(0);
    await expect(page.getByTestId("deep-research-toggle")).toHaveCount(0);
  });

  test("a temporary new chat replaces the greeting", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await startTemporaryChat(page);

    await expect(
      page.getByRole("heading", { name: "Temporary Chat", level: 1 }),
    ).toBeVisible();
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Got an idea/ }),
    ).toHaveCount(0);
  });

  test("phone Turn Off leaves temporary chat", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await startTemporaryChat(page);

    await expect(
      page.getByRole("heading", { name: "Temporary Chat", level: 1 }),
    ).toBeVisible();
    await page
      .locator(".g-welcome")
      .getByRole("button", { name: "Turn Off", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
  });

  test("Send stays disabled until the app is ready", async ({ page }) => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/bootstrap", async (route) => {
      await held;
      await route.continue();
    });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await expect(page.getByTestId("composer-textarea")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    release?.();
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
  });
});
