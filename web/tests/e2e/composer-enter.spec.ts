// UI-COMPOSER-4 / UI-COMPOSER-6: Enter follows the platform, the "send on
// Enter" setting, and a hardware keyboard on a touch device.

import { expect, test } from "./coverage-fixture";

import { waitForBootstrap } from "./helpers";

test.describe("composer Enter — desktop hardware keyboard", () => {
  test("Enter sends and Shift+Enter inserts a newline when send on Enter is on", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    const composer = page.getByTestId("composer-textarea");
    await expect(composer).toHaveAttribute("enterkeyhint", "send");

    await composer.fill("desktop enter send");
    await composer.press("Shift+Enter");
    await expect(composer).toHaveValue("desktop enter send\n");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);

    await composer.press("Enter");
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "desktop enter send",
    );
  });

  test("Enter inserts a newline and Control+Enter sends when send on Enter is off", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("switch", { name: "Send on Enter" }).click();
    await page.keyboard.press("Escape");

    const composer = page.getByTestId("composer-textarea");
    await expect(composer).toHaveAttribute("enterkeyhint", "enter");
    await composer.fill("mod enter send");
    await composer.press("Enter");
    await expect(composer).toHaveValue("mod enter send\n");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);

    await composer.press("Control+Enter");
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "mod enter send",
    );
  });

  test("IME composition during a stream does not send or stop", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    const composer = page.getByTestId("composer-textarea");
    await composer.fill("SLOW: desktop ime during stream");
    await composer.press("Enter");
    await expect(
      page.getByRole("button", { name: "Stop generating" }),
    ).toBeVisible();

    await composer.dispatchEvent("keydown", {
      key: "Enter",
      code: "Enter",
      isComposing: true,
      bubbles: true,
    });
    await composer.dispatchEvent("keydown", {
      key: "Escape",
      code: "Escape",
      isComposing: true,
      bubbles: true,
    });
    await expect(
      page.getByRole("button", { name: "Stop generating" }),
    ).toBeVisible();
    await expect(page.getByTestId("user-message-text")).toHaveCount(1);
  });
});

test.describe("composer Enter — touch", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("Enter inserts a newline and does not send", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    const composer = page.getByTestId("composer-textarea");
    await expect(composer).toHaveAttribute("enterkeyhint", "enter");

    let sent = false;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().includes("/messages")) {
        sent = true;
      }
    });
    await composer.fill("touch newline");
    await composer.press("Enter");
    await expect(composer).toHaveValue("touch newline\n");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
    expect(sent).toBe(false);

    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "touch newline",
    );
  });

  test("a hardware keyboard on a touch device follows send on Enter", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    const composer = page.getByTestId("composer-textarea");
    await composer.click();
    await page.keyboard.press("Control");
    await expect(composer).toHaveAttribute("enterkeyhint", "send");

    await composer.fill("hybrid enter send");
    await composer.press("Enter");
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "hybrid enter send",
    );
  });

  test("a hardware keyboard with send on Enter off inserts a newline", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    await page.locator('button[aria-label="Open sidebar"]:visible').click();
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("button", { name: "General" }).dispatchEvent("click");
    await dialog
      .getByRole("switch", { name: "Send on Enter" })
      .dispatchEvent("click");
    await page.keyboard.press("Escape");
    if (await page.getByRole("dialog", { name: "Navigation" }).isVisible()) {
      await page.keyboard.press("Escape");
    }

    const composer = page.getByTestId("composer-textarea");
    await composer.click();
    await page.keyboard.press("Control");
    await expect(composer).toHaveAttribute("enterkeyhint", "enter");
    await composer.fill("hybrid newline");
    await composer.press("Enter");
    await expect(composer).toHaveValue("hybrid newline\n");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);

    await composer.press("Control+Enter");
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "hybrid newline",
    );
  });

  test("IME composition during a stream does not send or stop", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    const composer = page.getByTestId("composer-textarea");
    await composer.fill("SLOW: ime during stream");
    await page.getByTestId("composer-send").click();
    await expect(
      page.getByRole("button", { name: "Stop generating" }),
    ).toBeVisible();

    await composer.dispatchEvent("keydown", {
      key: "Enter",
      code: "Enter",
      isComposing: true,
      bubbles: true,
    });
    await composer.dispatchEvent("keydown", {
      key: "Escape",
      code: "Escape",
      isComposing: true,
      bubbles: true,
    });
    await expect(
      page.getByRole("button", { name: "Stop generating" }),
    ).toBeVisible();
    await expect(page.getByTestId("user-message-text")).toHaveCount(1);
  });
});
