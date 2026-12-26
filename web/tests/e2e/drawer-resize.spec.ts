import { expect, test } from "./coverage-fixture";

import { waitForBootstrap } from "./helpers";

test.describe("mobile drawer closes at the desktop breakpoint", () => {
  test("an open drawer does not survive a resize to desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForBootstrap(page);

    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator('[data-slot="drawer-backdrop"]')).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: /history/i }),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

