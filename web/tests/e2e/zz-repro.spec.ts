import { expect, test, type Page } from "./coverage-fixture";
import { enableGlass, hideNextDevOverlay } from "./glass-helpers";

const read = (page: Page) =>
  page.evaluate(() => {
    const scrim = document.querySelector<HTMLElement>(".g-scrim");
    return `path=${location.pathname} len=${history.length} overlays=${(history.state?.oluneOverlays ?? []).length} dialogs=${document.querySelectorAll('[data-slot="dialog-content"]').length} scrim=${scrim ? `${getComputedStyle(scrim).opacity}/${getComputedStyle(scrim).pointerEvents}` : "-"}`;
  });

for (const width of [1280, 390]) {
  for (const motion of ["no-preference", "reduce"] as const) {
    test(`repro ${width} ${motion}`, async ({ page }) => {
      await enableGlass(page);
      await hideNextDevOverlay(page);
      await page.emulateMedia({ reducedMotion: motion });
      await page.setViewportSize({ width, height: 844 });
      const say = async (step: string) => {
        await page.waitForTimeout(1500);
        console.log("R", width, motion, step, await read(page));
      };
      await page.goto("/status");
      await page.goto("/glass-gallery");
      await expect(page.getByText("Flag on.")).toBeVisible();
      await say("loaded");
      for (const name of ["Open dialog", "Open guarded dialog", "Open paged sheet"]) {
        await page.getByRole("button", { name, exact: true }).click();
        await say(`opened ${name}`);
        await page.keyboard.press("Escape");
        await say("closed");
      }
      await page.getByRole("button", { name: "Open guarded dialog" }).click();
      await page.waitForTimeout(1000);
      await page.getByRole("button", { name: "Go deeper" }).click();
      await say("pushed");
      // Close the whole dialog from the pushed page.
      if (width === 1280) {
        await page.getByRole("button", { name: "Close", exact: true }).click();
      } else {
        await page.mouse.click(5, 5);
      }
      await say("closed from pushed page");
      await page.goBack();
      await say("after one Back");
    });
  }
}
