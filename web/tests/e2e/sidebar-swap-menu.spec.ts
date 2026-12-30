// An Account menu pressed while the glass sidebar waits to replace the current
// one stays on screen, and the sidebar is replaced once it closes. This is what
// people get, so it runs on the production server: the coverage run's webpack
// server holds React commits for lazy stylesheets, which the build does not do.

import { expect, test, type Page } from "./coverage-fixture";
import { waitForBootstrap } from "./helpers";
import { FE_PROD_URL } from "./shared-config";

type Kind = "sidebar" | "menu" | "styles";

// Holds back the glass sidebar, the menu code or the glass area stylesheets.
// Built file names are hashed, so each is found by what it holds.
async function holdFiles(page: Page, wanted: Set<Kind>) {
  const gates = new Map(
    [...wanted].map((kind) => {
      let release = () => {};
      const released = new Promise<void>((resolve) => (release = resolve));
      return [kind, { release, released, held: 0 }];
    }),
  );
  await page.route("**/_next/**", async (route) => {
    const type = route.request().resourceType();
    if (type !== "script" && type !== "stylesheet") return route.fallback();
    const response = await route.fetch();
    const body = await response.text();
    const kind: Kind | null =
      type === "stylesheet"
        ? // An area stylesheet holds nothing but its marker.
          body.length < 200 && body.includes("--glass-area-")
          ? "styles"
          : null
        : // The element that renders the mark, not code that looks for it.
          /"data-glass-mount":\s*"sidebar-glass"/.test(body)
          ? "sidebar"
          : body.includes("dropdown-menu-content")
            ? "menu"
            : null;
    const gate = kind && gates.get(kind);
    if (gate) {
      gate.held += 1;
      await gate.released;
    }
    await route.fulfill({ response });
  });
  return {
    held: (kind: Kind) => gates.get(kind)!.held,
    release: (kind: Kind) => gates.get(kind)?.release(),
  };
}

test.describe("an open Account menu and the arriving glass sidebar", () => {
  test.skip(
    process.env.COVERAGE === "1",
    "coverage serves next dev --webpack, not the build",
  );
  test.use({ baseURL: FE_PROD_URL, serviceWorkers: "block" });

  for (const loaded of [false, true]) {
    test(`pressed ${loaded ? "after" : "before"} the menu code arrives`, async ({
      page,
    }) => {
      const files = await holdFiles(
        page,
        new Set<Kind>(
          loaded ? ["sidebar", "styles"] : ["sidebar", "styles", "menu"],
        ),
      );
      await page.goto("/?glass=1", { waitUntil: "domcontentloaded" });
      await waitForBootstrap(page);
      await expect.poll(() => files.held("sidebar")).toBeGreaterThan(0);
      await expect.poll(() => files.held("styles")).toBeGreaterThan(0);

      const account = page.getByRole("button", { name: "Account menu" });
      const settings = page.getByRole("menuitem", { name: "Settings" });
      if (loaded) {
        // The menu code loads on first use. Use it once to get the real button.
        await account.click();
        await expect(settings).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(settings).toHaveCount(0);
      }

      // A search field in use keeps the glass sidebar waiting once it is in.
      await page
        .getByRole("searchbox", { name: "Search conversations" })
        .focus();
      files.release("sidebar");
      await page.waitForTimeout(1_000);
      const glass = page.locator('[data-glass-mount="sidebar-glass"]');
      await expect(glass).toHaveCount(0);

      if (!loaded) {
        await expect.poll(() => files.held("menu")).toBeGreaterThan(0);
      }
      await account.click();
      await page.waitForTimeout(500);
      files.release("menu");
      files.release("styles");

      await expect(settings).toBeVisible();
      // Several idle checks' worth of time, with the menu open.
      await page.waitForTimeout(1_000);
      await expect(settings).toBeVisible();
      await expect(glass).toHaveCount(0);

      await page.keyboard.press("Escape");
      await expect(glass).toBeAttached();
    });
  }
});
