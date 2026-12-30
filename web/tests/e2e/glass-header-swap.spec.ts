// The glass header arrives in its own chunk and replaces the current header.
// A Chat menu opened before that must not vanish with the old header, and focus
// on one of its buttons must not drop to the page.

import { expect, test, type Page } from "@playwright/test";

import { enableGlass, routeListStyles } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

async function gotoWithHeaderHeld(
  page: Page,
  width = 390,
  ready: (page: Page) => Promise<unknown> = waitForBootstrap,
): Promise<() => void> {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().url().includes("app-header-glass")) await held;
    await route.fallback();
  });
  await page.setViewportSize({ width, height: 844 });
  await enableGlass(page);
  await page.goto("/?glass=1");
  await ready(page);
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


test("Open sidebar keeps focus when the header is replaced after Escape", async ({
  page,
}) => {
  // Without the glass shell the list is the current one, which returns focus
  // to the header's button.
  await page.route(
    (url) =>
      url.href.includes("app-shell-glass") && !url.href.includes(".css"),
    (route) => route.abort(),
  );
  const release = await gotoWithHeaderHeld(page);
  const opener = page.getByRole("button", { name: "Open sidebar" });
  const list = page.locator("[data-shell-frame] > aside");
  await opener.click();
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(opener).toBeFocused();

  release();
  await expect(page.locator("header.g-toolbar")).toBeVisible();
  await expect(opener).toBeFocused();
});

test("focus stays on the header's New chat, not the list's", async ({
  page,
}) => {
  const release = await gotoWithHeaderHeld(page, 1280);
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  const header = page.locator('header[aria-label="Chat toolbar"]');
  await header.getByRole("button", { name: "New chat" }).focus();

  release();
  await expect(page.locator("header.g-toolbar")).toBeVisible();
  await expect(header.getByRole("button", { name: "New chat" })).toBeFocused();
});

// The coverage run's webpack server holds React's commit for a lazy stylesheet,
// so there the old header stays after its replacement's script is in.
test("focus is kept when a stylesheet holds the header swap", async ({
  page,
}) => {
  let releaseStyles = () => {};
  const styles = new Promise<void>((resolve) => (releaseStyles = resolve));
  await routeListStyles(page, async (route) => {
    await styles;
    await route.continue();
  });
  // The held stylesheet keeps the app short of ready, so wait for hydration only.
  const release = await gotoWithHeaderHeld(page, 390, () =>
    expect(page.locator("html[data-preboot-hydrated]")).toBeAttached(),
  );
  // Not Chat menu, whose focus the header already carries across by itself.
  const search = page.getByRole("button", { name: "Search and commands" });
  await page.getByRole("button", { name: "Open sidebar" }).focus();

  const script = page.waitForResponse((response) =>
    response.url().includes("app-header-glass"),
  );
  release();
  await (await script).finished();
  await page.waitForTimeout(1_000);
  if (process.env.COVERAGE === "1") {
    await expect(page.locator("header.g-toolbar")).toHaveCount(0);
  }
  // Focus moves on while the commit waits.
  await search.focus();
  releaseStyles();
  await expect(page.locator("header.g-toolbar")).toBeVisible();
  await expect(search).toBeFocused();
});

test("the composer keeps focus when the header is replaced", async ({
  page,
}) => {
  const release = await gotoWithHeaderHeld(page);
  const field = page.getByTestId("composer-textarea");
  await field.click();

  release();
  await expect(page.locator("header.g-toolbar")).toBeVisible();
  await expect(field).toBeFocused();
});
