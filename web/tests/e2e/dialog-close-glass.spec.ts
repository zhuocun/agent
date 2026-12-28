import { expect, test, type Page } from "./coverage-fixture";

import { enableGlass, hideNextDevOverlay } from "./glass-helpers";

const WIDTHS = [1280, 390] as const;

// Arrives at the gallery from another page, so Back has somewhere to go.
async function openGallery(page: Page, width: number): Promise<void> {
  await enableGlass(page);
  await hideNextDevOverlay(page);
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/status");
  await page.goto("/glass-gallery");
  await expect(page.getByText("Flag on.")).toBeVisible();
}

test.describe("glass dialog open and close", () => {
  for (const width of WIDTHS) {
    test(`${width}: the backdrop stays dimmed without motion`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openGallery(page, width);
      await page
        .getByRole("button", { name: "Open dialog", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      // The backdrop is painted, then bound again as the dialog settles.
      await page.waitForTimeout(700);
      await expect(page.locator(".g-scrim")).toHaveCSS("opacity", "1");
    });

    test(`${width}: one Back after closing from a pushed page leaves the page`, async ({
      page,
    }) => {
      await openGallery(page, width);
      await page.getByRole("button", { name: "Open guarded dialog" }).click();
      await page.getByRole("button", { name: "Go deeper" }).click();
      await expect(page.getByRole("dialog", { name: "Deeper" })).toBeVisible();
      if (width === 1280) {
        await page.getByRole("button", { name: "Close", exact: true }).click();
      } else {
        await page.mouse.click(5, 5);
      }
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect
        .poll(() =>
          page.evaluate(
            () => window.history.state?.oluneOverlays?.length ?? 0,
          ),
        )
        .toBe(0);
      await expect(page).toHaveURL(/\/glass-gallery$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/status$/);
    });
  }
});
