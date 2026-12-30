import { expect, test, type Page } from "./coverage-fixture";

import { waitForBootstrap } from "./helpers";
import { FE_PROD_URL } from "./shared-config";

// This file times a paint, and a screencast adds to the measured time: the
// config's video, and the frames a retry trace records. Both are off here
// only. A failure still has its screenshot, and a retry its DOM snapshots.
test.use({
  video: "off",
  trace: { mode: "on-first-retry", screenshots: false },
});

type TimedWindow = { firstIndicator: Promise<number | null> };

// Times, inside the page, from the click event on Send to the first painted
// frame that shows the indicator.
async function timeFirstIndicator(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as TimedWindow).firstIndicator = new Promise(
      (resolve) => {
        const shown = () =>
          [...document.querySelectorAll('div[aria-hidden="true"]')].some(
            (el) => {
              if (!el.textContent?.includes("Thinking")) return false;
              if (!el.querySelector(".ui-caption")) return false;
              const rect = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              return (
                rect.width > 0 &&
                rect.height > 0 &&
                style.visibility !== "hidden" &&
                style.opacity !== "0"
              );
            },
          );
        window.addEventListener(
          "click",
          (event) => {
            const start = event.timeStamp;
            const tick = () => {
              if (shown()) {
                // A task queued from a frame callback runs after its paint.
                setTimeout(() =>
                  resolve(Math.round(performance.now() - start)),
                );
              } else if (performance.now() - start > 2000) {
                resolve(null);
              } else {
                requestAnimationFrame(tick);
              }
            };
            requestAnimationFrame(tick);
          },
          { capture: true, once: true },
        );
      },
    );
  });
}

test.describe("first-turn typing indicator", () => {
  test("appears within 150 ms of the first send", async ({ page }) => {
    // Time the production build: `next dev` alone can take over 150 ms here.
    // Coverage runs have no production server and skip the budget below.
    await page.goto(process.env.COVERAGE === "1" ? "/" : FE_PROD_URL);
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("First turn timing");
    await timeFirstIndicator(page);
    await page.getByTestId("composer-send").click();
    const elapsed = await page.evaluate(
      () => (window as unknown as TimedWindow).firstIndicator,
    );

    // Printed on passing runs too, so CI logs show a drift before it fails.
    console.log(`first-turn typing indicator: ${elapsed} ms`);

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

