// The glass header arrives in its own chunk and replaces the current header.
// A Chat menu opened before that must not vanish with the old header.

import { expect, test, type Page } from "@playwright/test";

import { enableGlass } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

async function gotoWithHeaderHeld(
  page: Page,
  width = 390,
): Promise<() => void> {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().url().includes("app-header-glass")) await held;
    await route.continue();
  });
  await page.setViewportSize({ width, height: 844 });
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

test("a press on a menu row holds the swap until it lifts, then acts once", async ({
  page,
}) => {
  const release = await gotoWithHeaderHeld(page);
  await page.getByRole("button", { name: "Chat menu" }).click();
  const row = page.getByRole("menuitemcheckbox", { name: "Temporary chat" });
  await row.hover();
  await page.mouse.down();

  const script = page.waitForResponse((response) =>
    response.url().includes("app-header-glass"),
  );
  release();
  await (await script).finished();
  // Long enough for a swap that did not wait to show up.
  await page.waitForTimeout(1_000);
  await expect(page.locator("header.g-toolbar")).toHaveCount(0);
  await expect(row).toBeVisible();

  await page.mouse.up();
  // Only temporary chat offers Turn off. A second toggle would remove it again.
  const turnOff = page.getByRole("button", { name: /^turn off$/i });
  await expect(turnOff).toBeVisible();
  await expect(page.locator("header.g-toolbar")).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(turnOff).toBeVisible();
});

// A wide new chat has two buttons where the menu was.
for (const open of [true, false]) {
  test(`focus moves to Temporary chat when the ${
    open ? "open" : "closed"
  } wide Chat menu is replaced`, async ({ page }) => {
    const release = await gotoWithHeaderHeld(page, 1280);
    const trigger = page.getByRole("button", { name: "Chat menu" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    if (!open) {
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }

    release();
    await expect(
      page.getByRole("button", { name: "Temporary chat" }),
    ).toBeFocused();
    await expect(page.getByRole("menu")).toHaveCount(0);
  });
}

