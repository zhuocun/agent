import { expect, test } from "./coverage-fixture";

import { waitForBootstrap } from "./helpers";

test.describe("first-turn typing indicator", () => {
  test("appears within 150 ms of the first send", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("First turn timing");

    const elapsed = await page.evaluate(async () => {
      const send = document.querySelector(
        '[data-testid="composer-send"]',
      ) as HTMLButtonElement;
      const start = performance.now();
      send.click();
      return await new Promise<number | null>((resolve) => {
        const tick = () => {
          const indicator = [
            ...document.querySelectorAll('div[aria-hidden="true"]'),
          ].find(
            (el) =>
              el.textContent?.includes("Thinking") &&
              el.querySelector(".ui-caption"),
          );
          if (indicator) {
            const rect = indicator.getBoundingClientRect();
            const style = getComputedStyle(indicator);
            if (
              rect.width > 0 &&
              rect.height > 0 &&
              style.visibility !== "hidden" &&
              style.opacity !== "0"
            ) {
              resolve(Math.round(performance.now() - start));
              return;
            }
          }
          if (performance.now() - start > 2000) {
            resolve(null);
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    });

    expect(elapsed).not.toBeNull();
    // The 150 ms budget is a user-facing e2e check. Coverage runs the same
    // suite through an istanbul-instrumented webpack build, which can push
    // this first paint past 150 ms without a product regression. Coverage
    // still requires the indicator to appear, then detach before the answer.
    if (process.env.COVERAGE !== "1") {
      expect(elapsed ?? 9999).toBeLessThanOrEqual(150);
    }

    await expect
      .poll(async () => {
        const indicatorCount = await page
          .locator('div[aria-hidden="true"]')
          .filter({ has: page.locator(".ui-caption", { hasText: "Thinking" }) })
          .count();
        const assistant = page.getByTestId("assistant-message");
        if ((await assistant.count()) === 0) return "waiting";
        const text = (await assistant.last().innerText()).trim();
        if (text.length === 0) return "waiting";
        return indicatorCount === 0 ? "detached" : "overlap";
      })
      .toBe("detached");
  });
});

