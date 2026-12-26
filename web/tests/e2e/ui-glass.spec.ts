import { expect, test } from "./coverage-fixture";

import { enableGlass, expectGlassOff } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

test.describe("glass shared UI", () => {
  test("flag off keeps current controls", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.locator(".g-btn")).toHaveCount(0);
  });

  test("gallery exposes the shared glass controls", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
    await expect(page.getByRole("button", { name: "Primary" })).toBeVisible();
    await page.getByRole("radio", { name: "30 Days" }).click();
    await expect(page.getByRole("radio", { name: "30 Days" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByRole("switch").click();
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open dialog" }).click();
    await expect(page.getByRole("heading", { name: "Share Chat" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Primary" }).focus();
    const outline = await page
      .getByRole("button", { name: "Primary" })
      .evaluate((el) => getComputedStyle(el).outline);
    expect(outline).toContain("3px");
  });
});
