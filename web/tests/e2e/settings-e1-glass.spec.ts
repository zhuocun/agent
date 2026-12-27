import { expect, test, type Page } from "./coverage-fixture";

import { enableGlass, gotoWithGlass } from "./glass-helpers";
import {
  BE_URL,
  modelModeTrigger,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function openSettings(page: Page): Promise<void> {
  const openSidebar = page.locator('button[aria-label="Open sidebar"]:visible');
  if ((await openSidebar.count()) > 0) {
    await openSidebar.click();
  }
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
}

async function openChatDefaults(page: Page): Promise<void> {
  const wide = page.getByRole("navigation", { name: "Settings" });
  if (await wide.isVisible()) {
    await wide.getByRole("button", { name: "Chat Defaults" }).click();
    return;
  }
  await page.getByRole("button", { name: "Chat Defaults" }).click();
}

function spendPayload(days: number) {
  const daily = Array.from({ length: days }, (_, i) => ({
    date: `2026-05-${String(i + 1).padStart(2, "0")}`,
    costUsd: i === days - 1 ? 0.3 : i === 0 ? 0.5 : 0,
    messageCount: i === days - 1 ? 1 : i === 0 ? 1 : 0,
  }));
  return {
    rangeDays: days,
    currency: "USD",
    survivingMessagesUsd: 0.8,
    cumulativeMeterUsd: 1.25,
    daily,
    byModel: [],
    byConversation: [],
  };
}

async function mockSpend(page: Page): Promise<void> {
  await page.route(`${BE_URL}/api/account/spend**`, async (route) => {
    const url = new URL(route.request().url());
    const days = Number(url.searchParams.get("days") ?? "30");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(spendPayload(days)),
    });
  });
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

test.describe("glass settings, usage and keys", () => {
  test("usage meter and spend switch are on Usage and Spend", async ({
    page,
  }) => {
    await enableGlass(page);
    await mockSpend(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await expect(page.locator('[data-glass-mount="settings-dialog-glass"]')).toBeAttached();
    const wide = page.getByRole("navigation", { name: "Settings" });
    if (await wide.isVisible()) {
      await wide.getByRole("button", { name: "Usage and Spend" }).click();
    } else {
      await page.getByRole("button", { name: "Usage" }).click();
    }
    await expect(page.locator('[data-glass-mount="usage-meter-glass"]').first()).toBeAttached();
    await expect(page.getByTestId("spend-analytics-panel")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("spend-count-all")).toBeVisible();
    await page.getByTestId("spend-count-kept").click();
    await expect(page.getByTestId("spend-count-kept")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByTestId("spend-total-cumulative")).toBeVisible();
    await expect(page.getByTestId("spend-total-surviving")).toBeVisible();
  });

  test("budget menus open a custom amount page", async ({ page }) => {
    await enableGlass(page);
    await mockSpend(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    const wide = page.getByRole("navigation", { name: "Settings" });
    if (await wide.isVisible()) {
      await wide.getByRole("button", { name: "Usage and Spend" }).click();
    } else {
      await page.getByRole("button", { name: "Usage" }).click();
    }
    await page.getByRole("button", { name: "Monthly Budget" }).click();
    await page.getByRole("menuitem", { name: "Custom Amount…" }).click();
    await expect(page.getByTestId("budget-cap-input")).toBeVisible();
    await page.getByTestId("budget-cap-input").fill("12.5");
    await page.getByTestId("budget-cap-save").click();
    await expect(page.getByRole("button", { name: "Monthly Budget" })).toContainText(
      "$12.50",
    );
  });

  test("theme menu offers Light, Dark and System", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    const wide = page.getByRole("navigation", { name: "Settings" });
    if (await wide.isVisible()) {
      await wide.getByRole("button", { name: "General" }).click();
    }
    await page.getByTestId("theme-toggle").click();
    await expect(page.getByRole("menuitem", { name: "Light" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Dark" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "System" })).toBeVisible();
    await page.getByRole("menuitem", { name: "Dark" }).click();
  });

  test("guest Chat Defaults shows the shared tools sign-in row", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openChatDefaults(page);
    const row = page.getByTestId("defaults-tools-sign-in");
    await expect(row).toBeVisible();
    await expect(row).toContainText("Web Search and Deep Research");
    await expect(row).toContainText("Sign in to use them.");
    await expect(page.getByTestId("web-search-default")).toHaveCount(0);
  });

  test("signed-in Web Search default off survives a reload on a new chat", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    expect(await searchIsOn(page)).toBe(true);
    await openSettings(page);
    await openChatDefaults(page);
    const searchDefault = page.getByTestId("web-search-default");
    await expect(searchDefault).toBeVisible();
    await expect(searchDefault).toHaveAttribute("aria-checked", "true");
    await searchDefault.click();
    await expect(searchDefault).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Escape");
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.locator("html")).toHaveAttribute("data-glass", "");
    expect(await searchIsOn(page)).toBe(false);
  });

  test("BYOK keys page asks a guest to sign in", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await page.getByTestId("byok-section-toggle").click();
    await expect(page.getByText("Sign In to Add Keys")).toBeVisible();
  });

  test("phone Settings is a sheet whose pages slide", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await expect(page.getByRole("navigation", { name: "Settings" })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Chat Defaults" }).click();
    await expect(page.getByTestId("defaults-tools-sign-in")).toBeInViewport();
    await page.getByLabel("Back to Settings").click();
    await page.getByTestId("byok-section-toggle").click();
    await expect(page.getByText("Sign In to Add Keys")).toBeInViewport();
  });
});
