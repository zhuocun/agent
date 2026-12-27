// Service worker registration and offline reopen.
//
// The default e2e server is `next dev`, and layout.tsx registers `/sw.js` only
// when `NODE_ENV === "production"`. This spec talks to the production
// `next start` server on FE_PROD_PORT (see playwright.config.ts).
//
// The production failure is late registration: Next injects the afterInteractive
// register script after `window` `load`, so a listener that only waits for
// `load` never runs. The test waits until `document.readyState === "complete"`
// before it requires a registration, then checks that one online visit is
// enough for an offline reload and a new offline visit.
//
// Offline bootstrap cannot reach `/api/bootstrap` (API responses are never
// cached). A successful offline open is the app document plus either the
// welcome composer or the session retry screen — not a blank network error.

import { expect, test, type BrowserContext, type Page } from "./coverage-fixture";

import { FE_PROD_URL } from "./shared-config";

async function registrationCount(page: Page): Promise<number> {
  return page.evaluate(
    async () => (await navigator.serviceWorker.getRegistrations()).length,
  );
}

async function waitForActivatedWorker(page: Page): Promise<void> {
  await expect
    .poll(async () => registrationCount(page), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return;
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error("service worker did not take control"));
      }, 10_000);
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => {
          window.clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  });
}

async function expectOnlineAppOpen(page: Page): Promise<void> {
  await expect(page.getByTestId("composer-textarea")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("heading", { name: /Got an idea/ })).toBeVisible({
    timeout: 15_000,
  });
}

async function expectOfflineAppOpen(page: Page): Promise<void> {
  await expect
    .poll(async () => page.url(), { timeout: 15_000 })
    .toContain("localhost");
  await expect
    .poll(async () => page.evaluate(() => document.title), { timeout: 15_000 })
    .toMatch(/Olune/);
  // Wait for the settled screen. The welcome composer can flash before
  // bootstrap fails offline, so a brief composer frame is not a pass.
  await expect(
    page.getByRole("heading", { name: /Got an idea|Can't reach the server/ }),
  ).toBeVisible({ timeout: 15_000 });
  const body = (await page.locator("body").innerText()).trim();
  expect(body.length).toBeGreaterThan(0);
  expect(body).not.toMatch(/ERR_INTERNET_DISCONNECTED|This site can.t be reached/i);
}

async function cachedApiPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const paths: string[] = [];
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      for (const req of await cache.keys()) {
        const path = new URL(req.url).pathname;
        if (path.startsWith("/api/")) paths.push(path);
      }
    }
    return paths;
  });
}

async function navigateOffline(page: Page, action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (cause) {
    // Playwright WebKit can throw "internal error" on an offline navigation
    // even when the service worker still delivers the document.
    const message = cause instanceof Error ? cause.message : String(cause);
    if (!/WebKit encountered an internal error/.test(message)) throw cause;
  }
}

test.describe("service worker", () => {
  test.skip(
    process.env.COVERAGE === "1",
    "coverage rebuilds the FE with next dev --webpack, which does not register the worker",
  );
  test.use({
    baseURL: FE_PROD_URL,
    serviceWorkers: "allow",
  });

  test("registers after load and reopens offline after one online visit", async ({
    browser,
    browserName,
  }) => {
    test.setTimeout(60_000);
    const context: BrowserContext = await browser.newContext({
      baseURL: FE_PROD_URL,
      serviceWorkers: "allow",
    });
    const page = await context.newPage();

    await page.goto("/", { waitUntil: "load" });
    await expectOnlineAppOpen(page);

    // Late registration: the document has already finished loading.
    await expect
      .poll(async () => page.evaluate(() => document.readyState))
      .toBe("complete");

    await waitForActivatedWorker(page);

    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const keys = await caches.keys();
            return keys.length;
          }),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    expect(await cachedApiPaths(page)).toEqual([]);

    await context.setOffline(true);

    await navigateOffline(page, () =>
      page.reload({ waitUntil: "domcontentloaded" }),
    );
    await expectOfflineAppOpen(page);

    const fresh = await context.newPage();
    await navigateOffline(fresh, () =>
      fresh.goto("/", { waitUntil: "domcontentloaded" }),
    );
    if (browserName === "webkit" && fresh.url() === "about:blank") {
      // Playwright WebKit cannot start a new document while the context is
      // offline. A second navigation in the open tab still proves a new visit.
      await navigateOffline(page, () =>
        page.goto("/", { waitUntil: "domcontentloaded" }),
      );
      await expectOfflineAppOpen(page);
    } else {
      await expectOfflineAppOpen(fresh);
    }

    await context.close();
  });
});
