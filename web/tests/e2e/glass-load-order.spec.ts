// The glass areas download in two turns: what the empty home screen shows, then
// the rest. These tests watch which files the page asks for, never how long
// they take.

import type { Route } from "@playwright/test";

import { expect, test, type Page } from "./coverage-fixture";
import { gotoWithGlass, hideNextDevOverlay } from "./glass-helpers";

// Holds, fails or passes the composer's glass file, and notes which other areas'
// files the page has asked for.
async function watchAreaFiles(
  page: Page,
  composer: (route: Route) => unknown,
): Promise<Set<string>> {
  const asked = new Set<string>();
  await page.route("**/_next/static/**/*.js*", async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    const mounts = (name: string) =>
      new RegExp(`data-glass-mount["']?\\s*[:,]\\s*["']${name}["']`).test(code);
    for (const name of [
      "welcome-screen-glass",
      "settings-dialog-glass",
      "compare-view-glass",
    ]) {
      if (mounts(name)) asked.add(name);
    }
    if (mounts("composer-glass")) {
      asked.add("composer-glass");
      await composer(route);
      return;
    }
    await route.fulfill({ response });
  });
  return asked;
}

// Stops the page's timers, so the limit on the first turn runs only when a test
// runs it.
async function stopClock(page: Page): Promise<void> {
  await page.clock.install({ time: new Date("2026-12-01T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-01T12:00:01Z"));
}

const held = () => {
  let release: () => void = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
};

test.describe("glass load order", () => {
  test.beforeEach(async ({ page }) => {
    await hideNextDevOverlay(page);
    await stopClock(page);
  });

  // A script may still be on its way when a test ends.
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("the other areas wait for the first screen's files", async ({ page }) => {
    const composer = held();
    const asked = await watchAreaFiles(page, async (route) => {
      await composer.wait;
      await route.continue();
    });
    await gotoWithGlass(page);
    await expect
      .poll(() => asked.has("welcome-screen-glass") && asked.has("composer-glass"))
      .toBe(true);
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "");
    // Time for a request that should not be there to show up.
    await page.waitForTimeout(1000);
    expect([...asked]).not.toContain("settings-dialog-glass");
    expect([...asked]).not.toContain("compare-view-glass");

    composer.release();
    await expect.poll(() => [...asked]).toContain("settings-dialog-glass");
    await expect.poll(() => [...asked]).toContain("compare-view-glass");
  });

  test("a first screen file that fails does not stop the others", async ({
    page,
  }) => {
    const asked = await watchAreaFiles(page, (route) => route.abort("failed"));
    await gotoWithGlass(page);
    await expect.poll(() => [...asked]).toContain("settings-dialog-glass");
    await expect.poll(() => [...asked]).toContain("compare-view-glass");
  });

  test("a first screen file that never answers holds the others only to the limit", async ({
    page,
  }) => {
    const asked = await watchAreaFiles(page, () => new Promise(() => {}));
    await gotoWithGlass(page);
    await expect.poll(() => asked.has("composer-glass")).toBe(true);
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "");
    await page.clock.runFor(15_000);
    await expect.poll(() => [...asked]).toContain("settings-dialog-glass");
    await expect.poll(() => [...asked]).toContain("compare-view-glass");
  });

  test("opening settings asks for the others at once", async ({ page }) => {
    const asked = await watchAreaFiles(page, () => new Promise(() => {}));
    await gotoWithGlass(page, "/?action=settings");
    await expect.poll(() => [...asked]).toContain("compare-view-glass");
  });

  test("sending a message asks for the others at once", async ({ page }) => {
    const asked = await watchAreaFiles(page, () => new Promise(() => {}));
    await gotoWithGlass(page);
    await expect.poll(() => asked.has("composer-glass")).toBe(true);
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "");
    await page.getByTestId("composer-textarea").fill("Plan the launch week");
    expect([...asked]).not.toContain("compare-view-glass");
    await page.getByTestId("composer-send").click();
    // The welcome screen leaves on a timer before the message joins the thread.
    // Far short of the limit, so the limit is not what asks.
    await page.clock.runFor(1000);
    await expect.poll(() => [...asked]).toContain("compare-view-glass");
  });
});
