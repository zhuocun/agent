import { expect, test } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

test.describe("glass chat list and search", () => {
  test("list loading bars appear while bootstrap is held", async ({ page }) => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/bootstrap", async (route) => {
      await held;
      await route.continue();
    });
    await gotoWithGlass(page);
    await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    const loading = page
      .locator('[role="status"]')
      .filter({ hasText: "Loading chats" });
    await expect(loading).toBeAttached({ timeout: 5_000 });
    await expect(page.locator(".g-skr .sk").first()).toBeVisible({
      timeout: 5_000,
    });
    const box = await page.locator(".g-skr").first().boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(20);
    release?.();
    await waitForBootstrap(page);
    await expect(loading).toHaveCount(0);
  });

  for (const width of [768, 1280] as const) {
    test(`palette opens at ${width} and up`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
        timeout: 15_000,
      });
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await expect(
        page.locator('[data-glass-mount="command-palette-glass"]'),
      ).toBeAttached({ timeout: 15_000 });
      const palette = page.locator(".g-palp");
      await expect(palette).toBeVisible();
      const box = await palette.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(width === 768 ? 400 : 500);
      expect(box!.width).toBeLessThanOrEqual(640);
      expect(box!.y).toBeGreaterThan(0);
      await expect(
        page.getByRole("combobox", { name: "Search chats and commands" }),
      ).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(palette).toHaveCount(0);
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await expect(palette).toBeVisible();
      const row = page.locator(".g-pi").first();
      const rowBox = await row.boundingBox();
      expect(rowBox).not.toBeNull();
      const hit = await page.evaluate(
        ({ x, y }) => {
          const node = document.elementFromPoint(x, y);
          return node instanceof Element
            ? node.closest(".g-palp") != null
            : false;
        },
        { x: rowBox!.x + rowBox!.width / 2, y: rowBox!.y + rowBox!.height / 2 },
      );
      expect(hit).toBe(true);
      await row.click();
      await expect(palette).toHaveCount(0);
    });
  }

  test("phone Chats search is focused by the palette shortcut", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const search = page.getByRole("searchbox", { name: "Search conversations" });
    await expect(search).toBeVisible();
    const box = await search.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await search.fill("hello");
    await expect(search).toHaveValue("hello");
    await page.keyboard.press("Escape");
    await page.keyboard.press(
      process.platform === "darwin" ? "Meta+K" : "Control+K",
    );
    await expect(search).toBeFocused({ timeout: 5_000 });
    await expect(page.locator(".g-palp")).toHaveCount(0);
  });

  test("wide list is one tab stop and keeps conversation history", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const nav = page.getByRole("navigation", { name: "Conversation history" });
    await expect(nav).toBeVisible();
    const rows = nav.locator('[data-testid="sidebar-conversation-link"]');
    const count = await rows.count();
    if (count > 0) {
      const tabbable = await rows.evaluateAll(
        (nodes) => nodes.filter((node) => (node as HTMLElement).tabIndex === 0).length,
      );
      expect(tabbable).toBe(1);
    }
    await expect(page.getByTestId("sidebar-new-chat")).toBeVisible();
  });
});
