// On-demand scripts can 404 after a deploy or drop on a bad connection.
// These tests fail the deferred chunks and assert the shared recovery path:
// one automatic retry, then Retry or Reload, with markdown still readable.

import { expect, test, type Page, type Route } from "./coverage-fixture";

import { printGlassRecord, recordGlassLoading } from "./glass-load-record";
import { BE_URL, waitForBootstrap } from "./helpers";

const FE_ORIGIN = "http://localhost:3000";

const DEV_DEFERRED =
  /settings-dialog|command-palette|compare-view|dropdown-menu-impl|dialog-impl|drawer-impl|popover-impl|markdown-renderer|streamdown|auth-dialog-impl|share-dialog-impl|checkbox-impl/;

const PROD_MARKERS = [
  "settings-back-button",
  "Search actions & chats",
  "compare-view",
  "dropdown-menu-content",
  "dialog-backdrop",
  "drawer-content",
  "popover-content",
  "streamdown",
  "Show entered text",
  "share-create-link",
  "checkbox-indicator",
];

type FailMode = "404" | "abort";

function scriptPath(url: string): string {
  return new URL(url).pathname;
}

function isDevDeferredUrl(url: string): boolean {
  return DEV_DEFERRED.test(url);
}

function isProdHashedChunk(url: string): boolean {
  const path = scriptPath(url);
  if (!path.includes("/_next/static/chunks/")) return false;
  const file = path.split("/").pop() ?? "";
  if (
    file.startsWith("turbopack") ||
    file.includes("src_") ||
    file.includes("node_modules") ||
    file.includes("_app") ||
    file.includes("webpack")
  ) {
    return false;
  }
  return /^[0-9a-zA-Z~._-]+\.js$/.test(file);
}

async function initialScriptPaths(): Promise<Set<string>> {
  const html = await fetch(FE_ORIGIN + "/").then((response) => response.text());
  return new Set(
    [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((match) =>
      scriptPath(new URL(match[1], FE_ORIGIN).href),
    ),
  );
}

async function isDeferredScript(
  route: Route,
  initial: Set<string>,
): Promise<boolean> {
  const url = route.request().url();
  if (initial.has(scriptPath(url))) return false;
  if (isDevDeferredUrl(url)) return true;
  if (!isProdHashedChunk(url)) return false;
  const response = await route.fetch();
  const body = await response.text();
  return PROD_MARKERS.some((marker) => body.includes(marker));
}

async function failDeferredScripts(
  page: Page,
  mode: FailMode,
): Promise<{ failed: string[] }> {
  const initial = await initialScriptPaths();
  const failed: string[] = [];
  const deferredUrls = new Set<string>();
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    let deferred = deferredUrls.has(url);
    if (!deferred && request.resourceType() === "script") {
      try {
        deferred = await isDeferredScript(route, initial);
      } catch {
        deferred = false;
      }
    } else if (
      !deferred &&
      !initial.has(scriptPath(url)) &&
      (isDevDeferredUrl(url) || isProdHashedChunk(url))
    ) {
      deferred = true;
    }
    if (!deferred) {
      await route.continue();
      return;
    }
    deferredUrls.add(url);
    failed.push(url);
    if (mode === "404") {
      await route.fulfill({ status: 404, body: "missing" });
      return;
    }
    await route.abort("failed");
  });
  return { failed };
}

async function holdDeferredScripts(page: Page): Promise<() => void> {
  const initial = await initialScriptPaths();
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.resourceType() !== "script") {
      await route.continue();
      return;
    }
    let deferred = false;
    try {
      deferred = await isDeferredScript(route, initial);
    } catch {
      deferred = false;
    }
    if (deferred) await held;
    await route.continue();
  });
  return () => {
    release?.();
  };
}

// Holds or drops only the dev chunk of one module, so the menu that leads to
// it still loads.
async function gateScript(
  page: Page,
  name: RegExp,
  mode: "hold" | "abort" | "hold-then-abort",
): Promise<() => void> {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => name.test(url.pathname),
    async (route) => {
      if (mode === "abort") {
        await route.abort("failed");
        return;
      }
      await held;
      if (mode === "hold-then-abort") await route.abort("failed");
      else await route.continue();
    },
  );
  return release;
}

async function chooseSignIn(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign in" }).click();
}

test.describe("on-demand script recovery", () => {
  test.describe.configure({ timeout: 60_000 });
  test.afterEach(async ({ page }, testInfo) => printGlassRecord(page, testInfo));

  test("chat menu exposes popup semantics before the menu script loads", async ({
    page,
  }) => {
    const release = await holdDeferredScripts(page);
    await page.goto("/");
    await waitForBootstrap(page);
    const trigger = page.getByRole("button", { name: "Chat menu" });
    await expect(trigger).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    release();
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 15_000 });
  });

  test("a 404 of on-demand scripts shows Reload and keeps the answer readable", async ({
    page,
  }) => {
    await failDeferredScripts(page, "404");
    await page.goto("/");
    await waitForBootstrap(page);
    const draft = "unsent draft stays put";
    await page.getByTestId("composer-textarea").fill(draft);
    const urlBefore = page.url();

    await page.getByRole("button", { name: "Chat menu" }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByPlaceholder("Search actions & chats…")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reload" }).first()).toBeVisible();

    await page.goto("/?action=settings");
    await waitForBootstrap(page);
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reload" }).first()).toBeVisible();

    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("RICH_MARKDOWN: missing chunk");
    await page.getByTestId("composer-send").click();
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });
    await expect(assistant).toContainText("Here is a snippet");
    await expect(assistant.locator("[data-markdown-pending]")).toHaveCount(0);

    await page.getByTestId("composer-textarea").fill(draft);
    await page.waitForTimeout(500);
    expect(page.url()).toBe(urlBefore);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(draft);
  });

  test("an aborted on-demand script retries once, then offers Retry", async ({
    page,
  }) => {
    await failDeferredScripts(page, "abort");
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Reload" })).toHaveCount(0);
  });

  test("Cmd/Ctrl+K asks again for a palette that failed to load", async ({
    page,
  }) => {
    await gateScript(page, /command-palette/, "abort");
    await page.goto("/");
    await waitForBootstrap(page);
    const palette = page.getByPlaceholder("Search actions & chats…");

    await page.keyboard.press("ControlOrMeta+k");
    await expect(
      page.getByRole("button", { name: "Retry" }).first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(palette).toHaveCount(0);

    // The connection is back, and the person presses the shortcut again.
    await page.unrouteAll();
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 15_000 });
  });

  test("Retry after a dropped script opens the chat menu without reloading", async ({
    page,
  }) => {
    const state = await failDeferredScripts(page, "abort");
    await page.goto("/");
    await waitForBootstrap(page);
    const draft = "keep this draft";
    await page.getByTestId("composer-textarea").fill(draft);
    await page.getByRole("button", { name: "Chat menu" }).click();
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();

    // Each failed load is retried once on its own. Wait for those retries to
    // fail too, or one can succeed once the routes are lifted and open the menu
    // before Retry is pressed.
    await expect
      .poll(() =>
        state.failed.every(
          (url) => state.failed.indexOf(url) !== state.failed.lastIndexOf(url),
        ),
      )
      .toBe(true);

    await page.unroute("**/*");
    const urlBefore = page.url();
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 15_000 });
    expect(page.url()).toBe(urlBefore);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(draft);
    expect(state.failed.length).toBeGreaterThan(0);
  });

  for (const glass of [false, true]) {
    test(`${glass ? "glass" : "old UI"}: the banner does not move the composer`, async ({
      page,
    }) => {
      recordGlassLoading(page);
      await page.setViewportSize({ width: 390, height: 844 });
      if (glass) {
        await page.addInitScript(() => localStorage.setItem("olune.glass", "1"));
      }
      // Fail a script only once the UI is in. A glass stylesheet held back
      // keeps the webpack coverage build from mounting any glass part.
      const drop = await gateScript(page, /checkbox-impl/, "hold-then-abort");
      await page.goto("/");
      await waitForBootstrap(page);
      if (glass) {
        await expect(
          page.locator('[data-glass-mount="composer-glass"]'),
        ).toHaveCount(1);
      }
      await page.getByTestId("composer-textarea").fill("draft");
      const banner = page.getByTestId("chunk-recovery-banner");
      await expect(banner).toHaveCount(0);
      const send = page.getByTestId("composer-send");
      await expect(send).toBeEnabled();
      // Let the composer come to rest before taking its place.
      await send.hover();
      const before = await send.boundingBox();

      drop();
      await expect(banner).toBeVisible();
      await expect(banner).toBeInViewport({ ratio: 1 });
      expect(await send.boundingBox()).toEqual(before);
    });
  }

  for (const sidebar of ["glass", "first"] as const) {
    test(`glass: on the phone Chats screen with the ${sidebar} sidebar the banner covers no control`, async ({
      page,
    }) => {
      recordGlassLoading(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(() => localStorage.setItem("olune.glass", "1"));
      // The first sidebar stays when the glass one fails to load.
      if (sidebar === "first") {
        await gateScript(page, /sidebar-glass/, "abort");
      }
      // Fail a script only once the glass UI is in: failing it during the load
      // can take glass chunks with it.
      const drop = await gateScript(page, /checkbox-impl/, "hold-then-abort");
      await page.goto("/");
      await waitForBootstrap(page);
      await expect(
        page.locator('[data-glass-mount="composer-glass"]'),
      ).toHaveCount(1);
      if (sidebar === "glass") {
        await expect(
          page.locator('[data-glass-mount="sidebar-glass"]'),
        ).not.toHaveCount(0);
      }
      drop();
      const banner = page.getByTestId("chunk-recovery-banner");
      await expect(banner).toBeVisible();
      await page.getByRole("button", { name: "Open sidebar" }).click();
      const chats = page.getByRole("dialog", { name: "Chats" });
      const controls = [
        chats.getByRole("button", { name: /Account menu/ }),
        chats.getByRole("searchbox", { name: "Search conversations" }),
        chats.getByTestId("sidebar-new-chat"),
        ...(sidebar === "glass"
          ? [
              chats.getByRole("button", { name: "Filter chats" }),
              chats.getByRole("button", { name: "More", exact: true }),
            ]
          : []),
      ];
      // Polls: the screen slides in and the banner moves with it.
      const expectReachable = async () => {
        for (const control of controls) {
          await expect
            .poll(() =>
              control.evaluate((element) => {
                const box = element.getBoundingClientRect();
                const hit = document.elementFromPoint(
                  box.x + box.width / 2,
                  box.y + box.height / 2,
                );
                return element.contains(hit);
              }),
            )
            .toBe(true);
        }
      };
      await expect(banner).toBeInViewport({ ratio: 1 });
      await expectReachable();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      await expectReachable();
    });
  }

  test("sign-in chosen before its script arrives opens when it lands", async ({
    page,
  }) => {
    const release = await gateScript(page, /auth-dialog-impl/, "hold");
    await page.goto("/");
    await waitForBootstrap(page);
    await chooseSignIn(page);
    const heading = page.getByRole("heading", { name: "Sign in" });
    await expect(heading).toHaveCount(0);
    release();
    await expect(heading).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press("Escape");
    await expect(heading).toHaveCount(0);
  });

  test("Retry after a dropped sign-in script opens the form", async ({
    page,
  }) => {
    let lastAttempt = Date.now();
    page.on("requestfailed", (request) => {
      if (/auth-dialog-impl/.test(request.url())) lastAttempt = Date.now();
    });
    await gateScript(page, /auth-dialog-impl/, "abort");
    await page.goto("/");
    await waitForBootstrap(page);
    await chooseSignIn(page);
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
    // An automatic attempt still in flight would succeed once the route is
    // gone and open the form without Retry. Wait for the attempts to stop.
    await expect.poll(() => Date.now() - lastAttempt).toBeGreaterThan(1_000);
    await page.unrouteAll({ behavior: "wait" });
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("rows can be selected while the checkbox script is still loading", async ({
    page,
  }) => {
    await page.request.get(`${BE_URL}/api/bootstrap`);
    const created = await page.request.post(`${BE_URL}/api/conversations`, {
      data: { selectedTierId: "smart", isTemporary: false },
    });
    expect(created.status()).toBe(201);
    const { id } = await created.json();

    const release = await gateScript(page, /checkbox-impl/, "hold");
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("sidebar-select-toggle").click();
    const row = page.locator(`[data-conversation-id="${id}"]`);
    const pending = row.locator('[data-slot="checkbox-pending"]');
    await expect(pending).toBeVisible();
    await row.getByTestId("sidebar-conversation-link").click();
    await expect(pending).toHaveAttribute("data-checked", "");
    release();
    await expect(row.getByRole("checkbox")).toBeChecked({ timeout: 15_000 });
    await expect(pending).toHaveCount(0);
  });
});

for (const fail of ["abort", "500"] as const) {
  test(`a script still loading survives another script's ${fail}`, async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("olune.glass", "1"));
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The glass sidebar is imported once: nothing asks for it again.
    await page.route(/sidebar-glass.*\.js/, async (route) => {
      await held;
      await route.continue();
    });
    await page.route(/checkbox-impl.*\.js/, async (route) => {
      if (fail === "abort") await route.abort();
      else await route.fulfill({ status: 500, body: "" });
    });
    await page.goto("/");
    await waitForBootstrap(page);
    // The banner shows once the failed load has been reset and retried.
    await expect(page.getByTestId("chunk-recovery-banner")).toBeVisible();

    release();
    await expect(
      page.locator('[data-glass-mount="sidebar-glass"]'),
    ).not.toHaveCount(0, { timeout: 15_000 });
  });
}
