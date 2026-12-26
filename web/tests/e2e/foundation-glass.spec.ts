import { expect, test } from "./coverage-fixture";

import {
  disableGlass,
  enableGlass,
  expectGlassOff,
  gotoWithGlass,
} from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

test.describe("glass flag off", () => {
  test("welcome load stays on the current design", async ({ page }) => {
    await disableGlass(page);
    const css: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/glass.css")) css.push(request.url());
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    expect(css).toEqual([]);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });
});

test.describe("glass flag on", () => {
  test("query turns the flag on and loads tokens", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const bg = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
    );
    expect(bg).toBe("#f3f4f8");
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("gallery shows glass levels and type", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
    await expect(page.locator("[data-glass-surface='control']").first()).toBeVisible();
    await expect(page.locator("[data-glass-surface='thick']")).toBeVisible();
    await expect(page.locator("[data-glass-surface='opaque']")).toBeVisible();
    await page.getByRole("button", { name: "Focus ring target" }).focus();
    const outline = await page
      .getByRole("button", { name: "Focus ring target" })
      .evaluate((el) => getComputedStyle(el).outline);
    expect(outline).toContain("3px");
  });

  test("reduce motion skips spring travel", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Run panel spring" }).click();
    await expect(page.getByTestId("spring-value")).toHaveCSS(
      "transform",
      "matrix(1, 0, 0, 1, 80, 0)",
    );
  });
});
