// Regression coverage for the low-severity UI standards fixes: reading
// measure, Settings heading order, reduced-transparency scrims, Streamdown
// Lucide icons, and the status/share header layer. Each assertion fails on
// the pre-fix tree.

import { expect, test, type Page } from "./coverage-fixture";

import { waitForBootstrap } from "./helpers";

async function sendAndSettle(page: Page, prompt: string) {
  await page.getByTestId("composer-textarea").fill(prompt);
  await page.getByTestId("composer-send").click();
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
  return assistant;
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("low-severity UI standards", () => {
  test("desktop prose stays within 80ch", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await waitForBootstrap(page);
    await sendAndSettle(page, "RICH_MARKDOWN: measure");
    const chatMd = page.locator(".chat-md").last();
    await expect(chatMd).toBeVisible();
    const widths = await chatMd.evaluate((el) => {
      const probe = document.createElement("div");
      probe.style.width = "80ch";
      probe.style.position = "absolute";
      el.appendChild(probe);
      const result = { column: el.clientWidth, cap: probe.clientWidth };
      probe.remove();
      return result;
    });
    expect(widths.column).toBeLessThanOrEqual(widths.cap);
  });

  test("Settings headings do not skip a level", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const dialog = await openSettings(page);
    await expect(dialog.getByTestId("spend-analytics-panel")).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: "Usage & spend" }),
    ).toHaveJSProperty("tagName", "H3");
    const levels = await dialog.locator("h1, h2, h3, h4, h5, h6").evaluateAll(
      (nodes) =>
        nodes
          .filter((node) => (node as HTMLElement).getClientRects().length > 0)
          .map((node) => Number(node.tagName.slice(1))),
    );
    expect(levels.length).toBeGreaterThan(1);
    expect(levels[0]).toBe(2);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
    }
  });

  test("reduced transparency drops modal scrim blur", async ({
    page,
    context,
  }) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await openSettings(page);
    const backdropFilter = await page
      .locator('[data-slot="dialog-backdrop"]')
      .evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(backdropFilter).toBe("none");
  });

  test("code-block controls use Lucide icons", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await sendAndSettle(page, "RICH_MARKDOWN: icons");
    const copy = page.locator('[data-streamdown="code-block-copy-button"]');
    await expect(copy).toBeVisible();
    await expect(copy.locator("svg")).toHaveClass(/lucide/);
    const box = await copy.boundingBox();
    expect(box?.width).toBe(24);
    expect(box?.height).toBe(24);
  });

  test("status header uses the documented layer", async ({ page }) => {
    await page.goto("/status");
    const header = page.locator("header").first();
    await expect(header).toBeVisible();
    await expect(header).toHaveClass(/z-30/);
    await expect(header).not.toHaveClass(/z-40/);
  });
});
