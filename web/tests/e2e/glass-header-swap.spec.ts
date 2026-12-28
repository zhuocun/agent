// The glass header arrives in its own chunk and replaces the current header.
// A Chat menu opened before that must not vanish with the old header.

import { expect, test, type Page } from "@playwright/test";

import { enableGlass } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

async function gotoWithHeaderHeld(page: Page): Promise<() => void> {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().url().includes("app-header-glass")) await held;
    await route.continue();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await enableGlass(page);
  await page.goto("/?glass=1");
  await waitForBootstrap(page);
  await expect(page.locator("header.g-toolbar")).toHaveCount(0);
  return release;
}

test("an open Chat menu stays open when the glass header replaces the current one", async ({
  page,
}) => {
  const release = await gotoWithHeaderHeld(page);
  // Start from the composer, so closing the old menu has a place to return focus.
  await page.getByTestId("composer-textarea").click();
  await page.getByRole("button", { name: "Chat menu" }).click();
  await expect(page.getByRole("menu")).toBeVisible();

  release();
  await expect(page.locator("header.g-toolbar")).toBeVisible();
  await page.getByRole("menuitem", { name: "Compare Models" }).click();
  await expect(page.locator(".g-shell-compare-screen")).toBeVisible();
});

test("a Chat menu closed before the glass header arrives stays closed", async ({
  page,
}) => {
  const release = await gotoWithHeaderHeld(page);
  await page.getByRole("button", { name: "Chat menu" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  release();
  await expect(page.locator("header.g-toolbar")).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("a press on a menu row during the swap neither acts nor reopens the menu", async ({
  page,
}) => {
  const release = await gotoWithHeaderHeld(page);
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).hover();
  await page.mouse.down();

  release();
  await expect(page.locator("header.g-toolbar")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.getByTestId("temporary-chat-banner")).toHaveCount(0);
});
