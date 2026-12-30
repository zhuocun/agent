import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { expect, test, type Page, type Route } from "./coverage-fixture";

import { BE_URL, signInAsNewAccount, waitForBootstrap } from "./helpers";
import { disableGlass, enableGlass, gotoWithGlass } from "./glass-helpers";
import { DB_PATH } from "./shared-config";

const execFileAsync = promisify(execFile);

async function dropSidCookie(page: Page): Promise<void> {
  const cookies = await page.context().cookies();
  await page.context().clearCookies();
  await page
    .context()
    .addCookies(cookies.filter((cookie) => cookie.name !== "sid"));
}

async function expireSessionRows(page: Page): Promise<void> {
  const userId = await page.evaluate(() =>
    localStorage.getItem("olune.draftUserId"),
  );
  if (!userId) throw new Error("missing draft user id");
  await execFileAsync("python3", [
    "-c",
    "import sqlite3,sys; con=sqlite3.connect(sys.argv[1]); con.execute(\"update sessions set expires_at='2000-01-01 00:00:00' where user_id=?\", (sys.argv[2],)); con.commit()",
    DB_PATH,
    userId,
  ]);
}

async function hiddenAccountText(page: Page, name: string, draft: string) {
  await expect(page.locator("[data-preboot-greeting]")).toHaveText("");
  await expect(page.getByTestId("composer-textarea")).toHaveValue("");
  await expect(page.getByText(name, { exact: false })).toHaveCount(0);
  await expect(page.getByText(draft, { exact: true })).toHaveCount(0);
}

async function enableTemporaryByDefault(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("switch", { name: "Temporary chats by default" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.reload();
  await waitForBootstrap(page);
  await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
}

async function holdLoad(page: Page): Promise<() => void> {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const holdBootstrapRoute = async (route: Route) => {
    await held;
    await route.continue();
  };
  const delayChunk = async (route: Route) => {
    // Keep the shell up until the test releases, or 8 s if release never comes.
    // After release, later navigations must not keep paying that delay.
    await Promise.race([
      held,
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]);
    await route.continue();
  };
  await page.route("**/api/bootstrap", holdBootstrapRoute);
  await page.route("**/_next/static/chunks/**/*.js", delayChunk);
  return () => release?.();
}

async function holdBootstrap(page: Page): Promise<() => void> {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/bootstrap", async (route) => {
    await held;
    await route.continue();
  });
  return () => release?.();
}

async function expectHoldReleasedAndSidebarOpens(page: Page): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
    timeout: 10_000,
  });
  await expect(page.locator("html")).not.toHaveAttribute("data-ap");
  const sidebar = page.getByRole("button", { name: "Open sidebar" });
  if (!(await sidebar.isVisible())) {
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await expect(sidebar).toBeVisible();
  await sidebar.click();
  await expect(
    page.getByRole("dialog", { name: /^(Navigation|Chats)$/ }),
  ).toBeVisible({ timeout: 10_000 });
}

async function signInWithSavedDraft(page: Page, draft: string): Promise<void> {
  await page.goto("/");
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await page.getByTestId("composer-textarea").fill(draft);
  await expect
    .poll(async () =>
      page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
    )
    .toBe(draft);
}

async function holdFlaggedSwitch(page: Page): Promise<{
  releaseScripts: () => void;
  releaseGlass: () => void;
  releaseBootstrap: () => void;
}> {
  let releaseScripts: (() => void) | undefined;
  let releaseGlass: (() => void) | undefined;
  let releaseBootstrap: (() => void) | undefined;
  const scriptsHeld = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  const glassHeld = new Promise<void>((resolve) => {
    releaseGlass = resolve;
  });
  const bootstrapHeld = new Promise<void>((resolve) => {
    releaseBootstrap = resolve;
  });
  await page.route("**/api/bootstrap", async (route) => {
    await bootstrapHeld;
    await route.continue();
  });
  await page.route("**/_next/static/chunks/**/*.js", async (route) => {
    if (route.request().url().includes("app-shell-glass")) {
      await glassHeld;
    } else {
      await scriptsHeld;
    }
    await route.continue();
  });
  await page.route("**/*app-shell-glass*", async (route) => {
    await glassHeld;
    await route.continue();
  });
  return {
    releaseScripts: () => releaseScripts?.(),
    releaseGlass: () => releaseGlass?.(),
    releaseBootstrap: () => releaseBootstrap?.(),
  };
}

const OVERLAY_SCRIPT =
  /drawer-impl|dialog-impl|dropdown-menu-impl|settings-dialog|command-palette/;

async function delayOverlayScripts(page: Page, ms: number): Promise<void> {
  await page.route("**/_next/static/chunks/**/*.js", async (route) => {
    if (OVERLAY_SCRIPT.test(route.request().url())) {
      await new Promise((resolve) => setTimeout(resolve, ms));
    }
    await route.continue();
  });
}

async function blockIdleOverlayPreload(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 1;
    window.cancelIdleCallback = () => {};
  });
}

test.describe("preboot welcome shell", () => {
  test("server HTML includes the composer placeholder and starts one bootstrap", async ({
    page,
    request,
  }) => {
    const html = await request.get("/");
    expect(html.ok()).toBeTruthy();
    const body = await html.text();
    expect(body).toContain("Message Olune");
    expect(body).toContain("Got an idea?");
    expect(body).not.toContain("Loading Olune");
    expect(body).not.toContain("Explain a concept, simply");
    const glassBoot = body.indexOf('id="olune-glass-flag"');
    const firstStylesheet = body.indexOf('rel="stylesheet"');
    expect(glassBoot).toBeGreaterThan(-1);
    expect(firstStylesheet).toBeGreaterThan(-1);
    expect(glassBoot).toBeLessThan(firstStylesheet);

    const bootstraps: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "GET" && req.url().includes("/api/bootstrap")) {
        bootstraps.push(req.url());
      }
    });
    await page.goto("/");
    await waitForBootstrap(page);
    expect(bootstraps).toHaveLength(1);
  });

  test("first paint shows the resting composer and keeps typed text through takeover", async ({
    page,
  }) => {
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-app-ready", "");
    await expect(
      page.getByRole("list", { name: "Suggested prompts" }).getByRole("button"),
    ).toHaveCount(0);
    await expect(page.getByText("Explain a concept, simply")).toHaveCount(0);

    const send = page.getByTestId("composer-send");
    await expect(send).toBeDisabled();
    await expect(send).not.toHaveClass(/bg-brand-fill/);
    const sendPose = send.locator("span.relative > span").nth(1);
    await expect(sendPose.locator("svg")).toBeVisible();
    await expect(sendPose).toHaveCSS("opacity", "1");
    await expect(page.getByTestId("composer-more-actions")).toBeDisabled();
    const picker = page.locator('[data-testid="model-mode-trigger"]:visible');
    await expect(picker).toBeDisabled();
    await expect(picker).toContainText("Auto");

    await field.click();
    await field.pressSequentially("Keep this draft while scripts wait", { delay: 5 });
    await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      area.setSelectionRange(5, 9);
    });
    await send.click({ force: true });
    await field.press("Enter");
    await expect(field).toHaveValue("Keep this draft while scripts wait");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);

    const greeting = page.locator("[data-preboot-greeting]");
    const greetingText = await greeting.textContent();
    const greetingBox = await greeting.boundingBox();

    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("Keep this draft while scripts wait");
    await expect(field).toBeFocused();
    const selection = await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      return [area.selectionStart, area.selectionEnd];
    });
    expect(selection).toEqual([5, 9]);
    await expect(greeting).toHaveText(greetingText ?? "");
    const after = await greeting.boundingBox();
    expect(after?.y).toBe(greetingBox?.y);
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
  });

  test("Enter before ready does not add a line, Shift+Enter does, and IME Enter is left alone", async ({
    page,
  }) => {
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("hello");
    await field.press("Enter");
    await expect(field).toHaveValue("hello");
    await field.press("Shift+Enter");
    await expect(field).toHaveValue("hello\n");
    await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      area.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
          isComposing: true,
        }),
      );
    });
    await expect(field).toHaveValue("hello\n");
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("hello\n");
  });

  test("a returning visitor who has not seen the AI note sees it after ready", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("Seed a conversation");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await page.evaluate(() => {
      window.localStorage.removeItem("olune.ai-disclosure.shown");
    });
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();
  });

  test("a returning visitor with stored chats does not see the first-run welcome or No chats yet", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("A saved chat");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text")).toContainText("A saved chat");
    await expect(page.getByTestId("assistant-message").first()).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "New chat" }).first().click();
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.getByRole("button", { name: /Connect your API key/ })).toBeHidden();
    await expect(page.getByText("No chats yet")).toBeHidden();
    const greeting = page.locator("[data-preboot-greeting]");
    const before = await greeting.boundingBox();
    release();
    await waitForBootstrap(page);
    const after = await greeting.boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
  });

  test("temporary-by-default is shown from stored state before bootstrap", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("olune.draftOwner", "guest:temporary");
      localStorage.setItem(
        "olune.preboot",
        JSON.stringify({
          hasChats: false,
          temporary: true,
          greetingName: null,
          accountName: "Guest",
        }),
      );
      document.cookie =
        "olune.draftOwner=guest:temporary; path=/";
    });
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    release();
    await waitForBootstrap(page);
  });

  test("text typed before ready is saved as a draft when the app takes over", async ({
    page,
  }) => {
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("Typed before the app was ready", { delay: 5 });
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("Typed before the app was ready");
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const preboot = localStorage.getItem("olune.prebootDraft") ?? "";
          const fallbacks = localStorage.getItem("olune.draftFallbacks") ?? "";
          return `${preboot}\n${fallbacks}`;
        }),
      )
      .toContain("Typed before the app was ready");
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Typed before the app was ready",
    );
  });

  test("a temporary chat never stores text typed before ready", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => {
      localStorage.setItem("olune.draftOwner", "guest:temporary");
      localStorage.setItem(
        "olune.preboot",
        JSON.stringify({
          hasChats: false,
          temporary: true,
          greetingName: null,
          accountName: "Guest",
        }),
      );
      document.cookie =
        "olune.draftOwner=guest:temporary; path=/";
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await enableTemporaryByDefault(page);

    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    await field.click();
    await field.pressSequentially("Temporary words stay off disk", { delay: 5 });
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("Temporary words stay off disk");
    await page.waitForTimeout(700);
    const stored = await page.evaluate(() => ({
      preboot: localStorage.getItem("olune.prebootDraft"),
      fallbacks: localStorage.getItem("olune.draftFallbacks"),
    }));
    expect(stored.preboot).toBeNull();
    expect(stored.fallbacks ?? "").not.toContain("Temporary words stay off disk");
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
  });

  test("Open sidebar, Connect, and Turn off tapped before ready run once the app is ready", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const releaseSidebar = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    const sidebarButton = page.getByRole("button", { name: "Open sidebar" });
    await sidebarButton.click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );
    await expect(page.locator("#olune-preboot-status")).toHaveText(
      "Open sidebar waiting",
    );
    releaseSidebar();
    await waitForBootstrap(page);
    await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-preboot-wait",
    );
    await expect(page.locator("#olune-preboot-status")).toHaveText("");

    const releaseConnect = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    const connect = page.getByRole("button", { name: /Connect your API key/ });
    await expect(connect).toBeVisible();
    await connect.click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /connect/,
    );
    await expect(page.locator("#olune-preboot-status")).toContainText("waiting");
    releaseConnect();
    await waitForBootstrap(page);
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("Turn off tapped before ready leaves temporary mode once the app is ready", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await enableTemporaryByDefault(page);

    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    await page.getByRole("button", { name: "Turn off" }).click();
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("temporary-chat-banner")).toHaveCount(0);
  });

  test("Search, New chat, and Chat menu tapped before ready run once the app is ready", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const releaseSearch = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await page.getByRole("button", { name: "Search and commands" }).click();
    releaseSearch();
    await waitForBootstrap(page);
    await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible({
      timeout: 15_000,
    });

    await page.setViewportSize({ width: 1280, height: 844 });
    const releaseMenu = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await page.getByRole("button", { name: "Chat menu" }).click();
    releaseMenu();
    await waitForBootstrap(page);
    await expect(
      page.getByRole("menuitemcheckbox", { name: "Temporary chat" }),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("sidebar search and Advanced search tapped before ready still work once the app is ready", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    const search = page.getByRole("searchbox", { name: "Search conversations" });
    await expect(search).toBeVisible();
    await search.fill("kept search");
    await page.getByTestId("sidebar-advanced-search").click({ force: true });
    release();
    await waitForBootstrap(page);
    // Advanced search opens Search history, which hides the sidebar searchbox
    // from the accessibility tree. Close that dialog, then check the kept text.
    await expect(page.getByRole("dialog", { name: "Search history" })).toBeVisible({
      timeout: 15_000,
    });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Search history" })).toBeHidden();
    await expect(search).toHaveValue("kept search");
  });

  test("a saved draft is in the composer on the first painted frame", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("Saved before reload");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("Saved before reload");
    const release = await holdLoad(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Saved before reload",
    );
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Saved before reload",
    );
  });

  test("flag on shows no example suggestions", async ({ page }) => {
    await enableGlass(page);
    const release = await holdLoad(page);
    await page.goto("/?glass=1", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.getByRole("list", { name: "Suggested prompts" })).toBeHidden();
    release();
    await waitForBootstrap(page);
    await expect(page.getByRole("list", { name: "Suggested prompts" })).toBeHidden();
  });

  test("flag on never shows the temporary banner while loading", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await enableTemporaryByDefault(page);

    await enableGlass(page);
    const release = await holdLoad(page);
    await page.goto("/?glass=1", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-temporary",
      "",
    );
    await expect(page.getByTestId("temporary-chat-banner")).toBeHidden();
    release();
    await waitForBootstrap(page);
    await expect(
      page.locator('[data-glass-mount="welcome-screen-glass"]'),
    ).toBeAttached();
    await expect(page.getByTestId("temporary-chat-banner")).toContainText(
      "won’t be saved",
    );
    await expect(page.getByRole("button", { name: "Turn off" })).toHaveCount(0);
  });

  test("a bootstrap error still offers retry", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/bootstrap", async (route) => {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "INTERNAL",
              severity: "error",
              title: "Server error",
              body: "boom",
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto("/");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Try again" }).click();
    await waitForBootstrap(page);
    expect(calls).toBeGreaterThan(1);
  });

  test("an early tap shows a waiting state and a failed load clears it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let calls = 0;
    await page.route("**/api/bootstrap", async (route) => {
      calls += 1;
      if (calls === 1) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "INTERNAL",
              severity: "error",
              title: "Server error",
              body: "boom",
            },
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.route("**/_next/static/chunks/**/*.js", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue();
    });

    await page.goto("/", { waitUntil: "commit" });
    const sidebarButton = page.getByRole("button", { name: "Open sidebar" });
    await expect(sidebarButton).toBeVisible();
    await sidebarButton.click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("html")).not.toHaveAttribute("data-preboot-wait");
    await expect(page.locator("#olune-preboot-status")).toHaveText("");
  });

  test("waiting stays after ready until the queued overlay is on screen", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await delayOverlayScripts(page, 2500);
    const release = await holdBootstrap(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );
    release();
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
      timeout: 15_000,
    });
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );
    await expect(page.locator("#olune-preboot-status")).toHaveText(
      "Open sidebar waiting",
    );
    await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("html")).not.toHaveAttribute("data-preboot-wait");
    await expect(page.locator("#olune-preboot-status")).toHaveText("");
  });

  test("a failed overlay script clears the waiting state", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await blockIdleOverlayPreload(page);
    let failScripts = false;
    await page.route("**/_next/static/chunks/**/*.js", async (route) => {
      if (!OVERLAY_SCRIPT.test(route.request().url())) {
        await route.continue();
        return;
      }
      if (!failScripts) {
        await new Promise((resolve) => setTimeout(resolve, 8000));
      }
      if (failScripts) {
        await route.fulfill({ status: 404, body: "missing" });
        return;
      }
      await route.continue();
    });
    const release = await holdBootstrap(page);
    await page.goto("/", { waitUntil: "commit" });
    await page.getByRole("button", { name: "Open sidebar" }).click();
    release();
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
      timeout: 15_000,
    });
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );
    failScripts = true;
    await expect(page.locator("html")).not.toHaveAttribute("data-preboot-wait", {
      timeout: 20_000,
    });
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(0);
    await expect(page.locator("#olune-preboot-status")).toHaveText("");
  });

  test("Escape while the queued overlay is still loading clears the wait", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await delayOverlayScripts(page, 4000);
    const release = await holdBootstrap(page);
    await page.goto("/", { waitUntil: "commit" });
    await page.getByRole("button", { name: "Open sidebar" }).click();
    release();
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
      timeout: 15_000,
    });
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );
    await page.keyboard.press("Escape");
    await expect(page.locator("html")).not.toHaveAttribute("data-preboot-wait");
    await expect(page.locator("#olune-preboot-status")).toHaveText("");
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(0);
  });

  test("an early tap announces waiting only once", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await delayOverlayScripts(page, 1500);
    const release = await holdBootstrap(page);
    await page.goto("/", { waitUntil: "commit" });
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as Window & { __waitAnnouncements?: string[] }).__waitAnnouncements =
        seen;
      const note = () => {
        const live = document.getElementById("olune-preboot-status");
        const text = live?.textContent ?? "";
        if (text && seen[seen.length - 1] !== text) seen.push(text);
      };
      new MutationObserver(note).observe(document.documentElement, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    await page.getByRole("button", { name: "Open sidebar" }).click();
    release();
    await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible({
      timeout: 15_000,
    });
    const announcements = await page.evaluate(
      () =>
        (window as Window & { __waitAnnouncements?: string[] })
          .__waitAnnouncements ?? [],
    );
    expect(announcements).toEqual(["Open sidebar waiting"]);
  });

  test("a tap starts the overlay script before the app is ready", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await blockIdleOverlayPreload(page);
    const overlayRequests: string[] = [];
    page.on("request", (req) => {
      if (OVERLAY_SCRIPT.test(req.url())) overlayRequests.push(req.url());
    });
    const html = await page.request.get("/");
    expect(await html.text()).not.toMatch(OVERLAY_SCRIPT);
    const release = await holdBootstrap(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect
      .poll(() => overlayRequests.some((url) => url.includes("drawer-impl")), {
        timeout: 5_000,
      })
      .toBe(true);
    expect(overlayRequests.some((url) => url.includes("settings-dialog"))).toBe(
      false,
    );
    await expect(page.locator("html")).not.toHaveAttribute("data-app-ready", "");
    release();
    await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("flag off and flag on both paint the welcome composer", async ({
    page,
  }) => {
    await disableGlass(page);
    await page.goto("/");
    await expect(page.getByPlaceholder("Message Olune…")).toBeVisible();
    await waitForBootstrap(page);

    await enableGlass(page);
    await gotoWithGlass(page);
    await expect(page.getByPlaceholder("Message Olune…")).toBeVisible();
    await waitForBootstrap(page);
  });

  test("a signed-in reload still reaches the composer", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("cookie clear keeps the previous draft off the first paint", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("cookie clear draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("cookie clear draft");
    await context.clearCookies();
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.locator("[data-preboot-greeting]")).toHaveText(
      "Got an idea?",
    );
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
  });

  test("flag off keeps the suggestion rail at the production height", async ({
    page,
  }) => {
    await disableGlass(page);
    await page.goto("/?glass=0");
    await waitForBootstrap(page);
    const rail = page.getByRole("list", { name: "Suggested prompts" });
    await expect(rail).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(async () => (await rail.boundingBox())?.height ?? 0)
      .toBeGreaterThan(200);
    expect((await rail.boundingBox())?.height ?? 0).toBeLessThan(230);

    for (const width of [768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await expect
        .poll(async () => (await rail.boundingBox())?.height ?? 0)
        .toBeLessThan(110);
      expect((await rail.boundingBox())?.height ?? 0).toBeGreaterThan(70);
    }
  });

  test("a signed-in first frame reserves the greeting and draft without showing them", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page
      .getByTestId("composer-textarea")
      .fill("Keep this draft across reload");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("Keep this draft across reload");
    const greeting =
      (await page.locator("[data-preboot-greeting]").textContent()) ?? "";
    expect(greeting).toMatch(/^Got an idea, .+\?$/);
    const name = greeting.replace(/^Got an idea, /, "").replace(/\?$/, "");

    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await hiddenAccountText(page, name, "Keep this draft across reload");
    await page.waitForTimeout(1000);
    await hiddenAccountText(page, name, "Keep this draft across reload");
    const reservedGreeting = await page
      .locator("[data-preboot-greeting]")
      .boundingBox();
    const reservedComposer = await page.locator(".group\\/composer").boundingBox();
    expect(reservedGreeting?.height ?? 0).toBeGreaterThan(20);
    release();
    await waitForBootstrap(page);
    await expect(page.locator("[data-preboot-greeting]")).toHaveText(greeting);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Keep this draft across reload",
    );
    const readyGreeting = await page
      .locator("[data-preboot-greeting]")
      .boundingBox();
    const readyComposer = await page.locator(".group\\/composer").boundingBox();
    expect(
      Math.abs((readyGreeting?.y ?? 0) - (reservedGreeting?.y ?? 0)),
    ).toBeLessThan(2);
    expect(
      Math.abs((readyComposer?.y ?? 0) - (reservedComposer?.y ?? 0)),
    ).toBeLessThan(2);
  });

  for (const viewport of [
    { name: "phone", width: 390, height: 844 },
    { name: "desktop", width: 1280, height: 800 },
  ] as const) {
    test(`signed-in handover keeps greeting, draft, token line and Send in one frame on ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("/");
      await waitForBootstrap(page);
      await signInAsNewAccount(page);
      await page
        .getByTestId("composer-textarea")
        .fill("Keep this draft across reload");
      await expect
        .poll(async () =>
          page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
        )
        .toBe("Keep this draft across reload");
      const greeting =
        (await page.locator("[data-preboot-greeting]").textContent()) ?? "";
      expect(greeting).toMatch(/^Got an idea, .+\?$/);

      const release = await holdBootstrap(page);
      await page.reload({ waitUntil: "commit" });
      await expect(page.getByTestId("composer-textarea")).toBeVisible();
      await page.getByTestId("composer-textarea").focus();
      await hiddenAccountText(
        page,
        greeting.replace(/^Got an idea, /, "").replace(/\?$/, ""),
        "Keep this draft across reload",
      );
      const reservedY = await page.evaluate(() => {
        const composer = document.querySelector(".group\\/composer");
        return composer instanceof HTMLElement
          ? composer.getBoundingClientRect().y
          : -1;
      });
      await page.evaluate(() => {
        const samples: Array<{
          greeting: string;
          draft: string;
          y: number;
          sendBlue: boolean;
          token: boolean;
        }> = [];
        const sample = () => {
          const field = document.getElementById("composer-input");
          const composer = document.querySelector(".group\\/composer");
          const send = document.querySelector('[data-testid="composer-send"]');
          const estimate = document.querySelector(
            '[data-testid="cost-estimate"]',
          );
          const after =
            composer instanceof HTMLElement
              ? getComputedStyle(composer, "::after")
              : null;
          const sendStyle =
            send instanceof HTMLElement ? getComputedStyle(send) : null;
          const estimateStyle =
            estimate instanceof HTMLElement
              ? getComputedStyle(estimate)
              : null;
          const reservedToken =
            !!after &&
            after.content !== "none" &&
            after.opacity !== "0" &&
            Number.parseFloat(after.maxHeight) > 0;
          const liveToken =
            !!estimateStyle &&
            estimateStyle.opacity !== "0" &&
            (estimate as HTMLElement).getBoundingClientRect().height > 0;
          samples.push({
            greeting:
              document.querySelector("[data-preboot-greeting]")?.textContent ??
              "",
            draft: field instanceof HTMLTextAreaElement ? field.value : "",
            y:
              composer instanceof HTMLElement
                ? composer.getBoundingClientRect().y
                : -1,
            sendBlue:
              !!sendStyle &&
              sendStyle.backgroundColor !== "rgba(0, 0, 0, 0)" &&
              sendStyle.backgroundColor !== "transparent",
            token: reservedToken || liveToken,
          });
          (
            window as Window & { __handoverFrames?: typeof samples }
          ).__handoverFrames = samples;
          if (
            !(window as Window & { __handoverStop?: boolean }).__handoverStop
          ) {
            requestAnimationFrame(sample);
          }
        };
        requestAnimationFrame(sample);
      });
      release();
      await expect(page.getByTestId("composer-textarea")).toHaveValue(
        "Keep this draft across reload",
      );
      await expect(page.locator("[data-preboot-greeting]")).toHaveText(greeting);
      await page.evaluate(() => {
        (window as Window & { __handoverStop?: boolean }).__handoverStop = true;
      });
      const frames = await page.evaluate(() => {
        return (
          (
            window as Window & {
              __handoverFrames?: Array<{
                greeting: string;
                draft: string;
                y: number;
                sendBlue: boolean;
                token: boolean;
              }>;
            }
          ).__handoverFrames ?? []
        );
      });
      expect(frames.length).toBeGreaterThan(2);
      for (const frame of frames) {
        expect(Math.abs(frame.y - reservedY)).toBeLessThan(2);
        expect(frame.sendBlue).toBe(true);
        if (viewport.name === "phone") {
          expect(frame.token).toBe(true);
        }
        const revealed = frame.greeting.length > 0 || frame.draft.length > 0;
        if (!revealed) continue;
        expect(frame.greeting).toBe(greeting);
        expect(frame.draft).toBe("Keep this draft across reload");
      }
    });
  }

  test("deleting only sid keeps the previous account name and draft off first paint", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("expired session draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("expired session draft");
    const greeting =
      (await page.locator("[data-preboot-greeting]").textContent()) ?? "";
    const name = greeting.replace(/^Got an idea, /, "").replace(/\?$/, "");
    await dropSidCookie(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await hiddenAccountText(page, name, "expired session draft");
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.locator("[data-preboot-greeting]")).toHaveText(
      "Got an idea?",
    );
    const owner = (await page.context().cookies()).find(
      (cookie) => cookie.name === "olune.draftOwner",
    );
    expect(owner?.value.startsWith("guest:")).toBe(true);
  });

  test("an expired session row keeps the previous account name and draft off first paint", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("db expired session draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("db expired session draft");
    const greeting =
      (await page.locator("[data-preboot-greeting]").textContent()) ?? "";
    const name = greeting.replace(/^Got an idea, /, "").replace(/\?$/, "");
    await expireSessionRows(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await hiddenAccountText(page, name, "db expired session draft");
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.locator("[data-preboot-greeting]")).toHaveText(
      "Got an idea?",
    );
    const owner = (await page.context().cookies()).find(
      (cookie) => cookie.name === "olune.draftOwner",
    );
    expect(owner?.value.startsWith("guest:")).toBe(true);
  });

  test("a failed bootstrap never shows the previous account name or draft", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("failed bootstrap draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("failed bootstrap draft");
    const greeting =
      (await page.locator("[data-preboot-greeting]").textContent()) ?? "";
    const name = greeting.replace(/^Got an idea, /, "").replace(/\?$/, "");
    await page.route("**/api/bootstrap", (route) => route.abort("failed"));
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(name, { exact: false })).toHaveCount(0);
    await expect(
      page.getByText("failed bootstrap draft", { exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-ap",
    );
  });

  test("typing before the account draft appears keeps the typed text and the saved draft", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("saved account draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("saved account draft");
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await expect(field).toHaveValue("");
    await field.click();
    await field.pressSequentially("typed first", { delay: 5 });
    await expect(field).toHaveValue("typed first");
    await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      area.setSelectionRange(5, 5);
    });
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("saved account draft\ntyped first");
    const caret = await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      return [area.selectionStart, area.selectionEnd];
    });
    expect(caret).toEqual([
      "saved account draft\n".length + 5,
      "saved account draft\n".length + 5,
    ]);
    await field.press("!");
    await expect(field).toHaveValue("saved account draft\ntyped! first");
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const stored = localStorage.getItem("olune.prebootDraft") ?? "";
          const fallbacks = localStorage.getItem("olune.draftFallbacks") ?? "";
          return `${stored}\n${fallbacks}`;
        }),
      )
      .toContain("saved account draft");
  });

  test("IME composition before the account draft appears waits for compositionend", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("saved account draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("saved account draft");
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await expect(field).toHaveValue("");
    await field.click();
    await page.evaluate(() => {
      const state = { started: false, ended: false };
      (window as Window & { __ime?: typeof state }).__ime = state;
      document.addEventListener(
        "compositionstart",
        (event) => {
          if ((event.target as HTMLElement | null)?.id === "composer-input") {
            state.started = true;
          }
        },
        true,
      );
      document.addEventListener(
        "compositionend",
        (event) => {
          if ((event.target as HTMLElement | null)?.id === "composer-input") {
            state.ended = true;
          }
        },
        true,
      );
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.imeSetComposition", {
      text: "にほん",
      selectionStart: 3,
      selectionEnd: 3,
    });
    await expect(field).toHaveValue("にほん");
    const before = await page.evaluate(() => {
      const state = (window as Window & {
        __ime?: { started: boolean; ended: boolean };
      }).__ime;
      return state ?? { started: false, ended: false };
    });
    expect(before.started).toBe(true);
    expect(before.ended).toBe(false);
    const bootstrapDone = page.waitForResponse(
      (response) =>
        response.url().includes("/api/bootstrap") && response.ok(),
    );
    release();
    await bootstrapDone;
    const during = await page.evaluate(() => {
      const field = document.getElementById("composer-input");
      const state = (window as Window & {
        __ime?: { started: boolean; ended: boolean };
      }).__ime;
      return {
        ended: state?.ended ?? false,
        value: field instanceof HTMLTextAreaElement ? field.value : "",
      };
    });
    if (!during.ended) {
      expect(during.value).toBe("にほん");
    }
    if (!during.ended) {
      await cdp.send("Input.insertText", { text: "にほん" });
    }
    await expect(field).toHaveValue("saved account draft\nにほん");
    await waitForBootstrap(page);
    const caret = await field.evaluate((node) =>
      node instanceof HTMLTextAreaElement ? node.selectionStart : -1,
    );
    expect(caret).toBe("saved account draft\nにほん".length);
  });

  test("sending early typed text restores the saved account draft", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    const draftField = page.getByTestId("composer-textarea");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await draftField.fill("");
      await draftField.fill("saved account draft");
      try {
        await expect
          .poll(
            async () =>
              page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
            { timeout: 15_000 },
          )
          .toBe("saved account draft");
        break;
      } catch (error) {
        if (attempt === 2) throw error;
      }
    }
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("typed first", { delay: 5 });
    await expect(field).toHaveValue("typed first");
    const send = page.getByTestId("composer-send");
    await expect
      .poll(async () =>
        send.evaluate((button) => (button as HTMLButtonElement).disabled),
      )
      .toBe(false);
    const box = await send.boundingBox();
    if (!box) throw new Error("send button has no box");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("typed first");
    await page.waitForTimeout(400);
    const sendAfter = await send.boundingBox();
    if (sendAfter) {
      await page.mouse.move(
        sendAfter.x + sendAfter.width / 2,
        sendAfter.y + sendAfter.height / 2,
      );
    }
    await page.mouse.up();
    await expect(page.getByTestId("user-message-text")).toHaveText("typed first");
    await expect(field).toHaveValue("saved account draft");
  });

  test("sending early typed text releases the account hold", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    const draftField = page.getByTestId("composer-textarea");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await draftField.fill("");
      await draftField.fill("saved account draft");
      try {
        await expect
          .poll(
            async () =>
              page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
            { timeout: 15_000 },
          )
          .toBe("saved account draft");
        break;
      } catch (error) {
        if (attempt === 2) throw error;
      }
    }
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("typed first", { delay: 5 });
    await expect(field).toHaveValue("typed first");
    const send = page.getByTestId("composer-send");
    await expect
      .poll(async () =>
        send.evaluate((button) => (button as HTMLButtonElement).disabled),
      )
      .toBe(false);
    const box = await send.boundingBox();
    if (!box) throw new Error("send button has no box");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("typed first");
    await page.waitForTimeout(400);
    const sendAfter = await send.boundingBox();
    if (sendAfter) {
      await page.mouse.move(
        sendAfter.x + sendAfter.width / 2,
        sendAfter.y + sendAfter.height / 2,
      );
    }
    await page.mouse.up();
    await expect(page.getByTestId("user-message-text")).toHaveText("typed first");
    await expect(field).toHaveValue("saved account draft");
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
      timeout: 5_000,
    });
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible({
      timeout: 5_000,
    });
  });

  test("placing the saved draft releases the account hold", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInWithSavedDraft(page, "saved account draft");
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    release();
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "saved account draft",
    );
    await expectHoldReleasedAndSidebarOpens(page);
  });

  test("a signed-in visit with no draft releases the account hold", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    release();
    await expectHoldReleasedAndSidebarOpens(page);
  });

  test("an owner mismatch releases the account hold", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInWithSavedDraft(page, "saved account draft");
    await dropSidCookie(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("typed first", { delay: 5 });
    release();
    await expect(field).toHaveValue("typed first");
    await expectHoldReleasedAndSidebarOpens(page);
  });

  test("a failed bootstrap releases the account hold", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInWithSavedDraft(page, "failed bootstrap draft");
    await page.route("**/api/bootstrap", (route) => route.abort("failed"));
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
      timeout: 10_000,
    });
    await page.unroute("**/api/bootstrap");
    await page.getByRole("button", { name: "Try again" }).click();
    await waitForBootstrap(page);
    await expectHoldReleasedAndSidebarOpens(page);
  });

  test("switching conversation releases the account hold", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("first chat");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text")).toHaveText("first chat");
    await expect(page.getByTestId("assistant-message").first()).toBeVisible();
    await expect(page.getByTestId("sidebar-conversation-link")).toHaveCount(1);
    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await page.getByTestId("composer-textarea").fill("saved account draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("saved account draft");
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    release();
    await expect(page.getByTestId("sidebar-conversation-link")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("sidebar-conversation-link").click();
    await expect(page.getByTestId("user-message-text")).toHaveText("first chat");
    await expectHoldReleasedAndSidebarOpens(page);
  });

  test("unmounting the chat releases the account hold", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInWithSavedDraft(page, "saved account draft");
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-ap", "");
    await page.evaluate(() => {
      const link = document.createElement("a");
      link.href = "/status";
      link.id = "leave-chat";
      link.textContent = "status";
      document.body.appendChild(link);
    });
    await page.locator("#leave-chat").click();
    await page.waitForURL("**/status");
    await expect(page.getByTestId("composer-textarea")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
      timeout: 10_000,
    });
    release();
    await page.goBack();
    await waitForBootstrap(page);
    await expectHoldReleasedAndSidebarOpens(page);
  });

  test("a mismatched owner keeps only the text typed before ready", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("saved account draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("saved account draft");
    await dropSidCookie(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("typed first", { delay: 5 });
    const posts: string[] = [];
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        /\/api\/conversations\/[^/]+\/messages$/.test(request.url())
      ) {
        const body = request.postDataJSON() as { text?: unknown };
        if (typeof body.text === "string") posts.push(body.text);
      }
    });
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("typed first");
    await expect(page.getByText("saved account draft")).toHaveCount(0);
    await field.press("Enter");
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("typed first");
    await expect(field).toHaveValue("");
    await expect(page.getByText("saved account draft")).toHaveCount(0);
    await field.press("Enter");
    await page.waitForTimeout(400);
    expect(posts).toEqual(["typed first"]);
  });

  test("an expired session row keeps only the text typed before ready", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("saved account draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("saved account draft");
    await expireSessionRows(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("typed first", { delay: 5 });
    const posts: string[] = [];
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        /\/api\/conversations\/[^/]+\/messages$/.test(request.url())
      ) {
        const body = request.postDataJSON() as { text?: unknown };
        if (typeof body.text === "string") posts.push(body.text);
      }
    });
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("typed first");
    await expect(page.getByText("saved account draft")).toHaveCount(0);
    await field.press("Enter");
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("typed first");
    await expect(field).toHaveValue("");
    await expect(page.getByText("saved account draft")).toHaveCount(0);
    await field.press("Enter");
    await page.waitForTimeout(400);
    expect(posts).toEqual(["typed first"]);
  });

  test("clicking Send after an owner change clears the typed text", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByTestId("composer-textarea").fill("saved account draft");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("saved account draft");
    await dropSidCookie(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("typed first", { delay: 5 });
    const posts: string[] = [];
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        /\/api\/conversations\/[^/]+\/messages$/.test(request.url())
      ) {
        const body = request.postDataJSON() as { text?: unknown };
        if (typeof body.text === "string") posts.push(body.text);
      }
    });
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("typed first");
    await page.getByTestId("composer-send").click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("typed first");
    await expect(field).toHaveValue("");
    await field.press("Enter");
    await page.waitForTimeout(400);
    expect(posts).toEqual(["typed first"]);
  });

  test("a guest owner marker expires no later than the session cookie", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const cookies = await context.cookies();
    const owner = cookies.find((cookie) => cookie.name === "olune.draftOwner");
    const sid = cookies.find((cookie) => cookie.name === "sid");
    expect(owner?.value.startsWith("guest:")).toBe(true);
    expect(owner?.expires ?? 0).toBeGreaterThan(Date.now() / 1000);
    expect(owner?.expires ?? 0).toBeLessThanOrEqual((sid?.expires ?? 0) + 5);
  });

  test("flag on keeps early typing, focus, and taps across the frame switch", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    const hold = await holdFlaggedSwitch(page);
    await page.goto("/?glass=1", { waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await expect(page.locator("[data-shell-main]")).toHaveCount(0);
    await field.click();
    await field.pressSequentially("typed before the frame", { delay: 5 });
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );
    await field.click();
    await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      area.setSelectionRange(6, 12);
    });
    await expect(field).toBeFocused();

    hold.releaseScripts();
    await expect(page.locator("[data-shell-main]")).toHaveCount(1);
    await expect(page.getByTestId("app-shell-glass")).toHaveCount(0);
    await expect(field).toHaveValue("typed before the frame");
    await expect(field).toBeFocused();
    expect(
      await field.evaluate((node) => {
        const area = node as HTMLTextAreaElement;
        return [area.selectionStart, area.selectionEnd];
      }),
    ).toEqual([6, 12]);
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );

    hold.releaseGlass();
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await expect(field).toHaveValue("typed before the frame");
    await expect(field).toBeFocused();
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );

    hold.releaseBootstrap();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("typed before the frame");
    await expect(page.getByRole("dialog", { name: "Chats" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("#olune-preboot-status")).toHaveText("");
    await expect(field).toHaveValue("typed before the frame");
  });

  test("flag on keeps the focused composer through hydration", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    const hold = await holdFlaggedSwitch(page);
    await page.goto("/?glass=1", { waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    // Empty on purpose: typed text would be carried over to a new field.
    await field.click();
    const fieldNode = await field.elementHandle();

    hold.releaseScripts();
    await expect(page.locator("[data-shell-main]")).toHaveCount(1);
    expect(await fieldNode!.evaluate((node) => node.isConnected)).toBe(true);
    await expect(field).toBeFocused();
    hold.releaseGlass();
    hold.releaseBootstrap();
  });

  test("a press held while the glass header arrives still opens the list", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/app-header-glass/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const open = page.getByRole("button", { name: "Open sidebar" });
    await open.hover();
    await page.mouse.down();
    const arrived = page.waitForResponse(/app-header-glass/);
    release();
    await arrived;
    // Long enough for an early swap to replace the button under the press.
    await page.waitForTimeout(800);
    await page.mouse.up();
    await expect(page.getByRole("dialog", { name: "Chats" })).toBeVisible();
  });

  test("a press begun before the app loads still opens the list", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    const hold = await holdFlaggedSwitch(page);
    hold.releaseBootstrap();
    await page.goto("/?glass=1", { waitUntil: "commit" });
    await page.getByRole("button", { name: "Open sidebar" }).hover();
    await page.mouse.down();
    const arrived = page.waitForResponse(/app-header-glass/);
    hold.releaseScripts();
    await arrived;
    // Long enough for an early swap to replace the button under the press.
    await page.waitForTimeout(800);
    await page.mouse.up();
    hold.releaseGlass();
    await expect(page.getByRole("dialog", { name: "Chats" })).toBeVisible();
  });

  // A webpack build (dev and coverage) holds the app's first commit on this
  // stylesheet, so the tap lands after the app has read its queue.
  test("a tap made while the list's stylesheet stalls still opens the list", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let ask: () => void = () => {};
    const asked = new Promise<void>((resolve) => {
      ask = resolve;
    });
    await page.route(
      (url) =>
        url.pathname.includes("chat-list-glass") &&
        url.pathname.endsWith(".css"),
      async (route) => {
        ask();
        await held;
        await route.continue();
      },
    );
    // Answered once the stylesheet is on its way, so that the render it causes
    // is the one the stylesheet holds.
    await page.route("**/api/bootstrap", async (route) => {
      await asked;
      await route.continue();
    });
    const answered = page.waitForResponse("**/api/bootstrap");
    await page.goto("/?glass=1", { waitUntil: "commit" });
    // The app renders what the bootstrap answered while the stylesheet is away.
    await (await answered).finished();
    await page.waitForTimeout(2_000);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    release();
    await expect(page.getByRole("dialog", { name: "Chats" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("html")).not.toHaveAttribute("data-preboot-wait");
  });

  test("a tap made before the load fails still opens the list", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/bootstrap", async (route) => {
      await held;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "INTERNAL",
            severity: "error",
            title: "Server error",
            body: "boom",
          },
        }),
      });
    });
    await page.goto("/?glass=1", { waitUntil: "commit" });
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-preboot-wait",
      /sidebar/,
    );
    release();
    await expect(page.getByRole("dialog", { name: "Chats" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("html")).not.toHaveAttribute("data-preboot-wait");
  });

  test("a press whose lift never arrives does not hold back the glass header", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/app-header-glass/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await page.evaluate(() =>
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerId: 99 }),
      ),
    );
    release();
    await expect(
      page.locator('button.g-ibtn[aria-label="Open sidebar"]'),
    ).toBeVisible({ timeout: 20_000 });
  });

  test("a signed-in draft keeps the composer still through takeover", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page
      .getByTestId("composer-textarea")
      .fill("Keep this draft across reload");
    await expect
      .poll(async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      )
      .toBe("Keep this draft across reload");

    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toHaveValue("");
    await field.click();
    const composer = page.locator(".group\\/composer");
    const send = page.getByTestId("composer-send");
    const reservedTokens = async () =>
      composer.evaluate((node) => getComputedStyle(node, "::after").content);
    await expect.poll(reservedTokens).toBe('"8 tokens in"');
    const sendFill = async () =>
      send.evaluate((node) => getComputedStyle(node).backgroundColor);
    const beforeFill = await sendFill();
    const before = await composer.boundingBox();
    release();
    await waitForBootstrap(page);
    await field.click();
    await expect(field).toHaveValue("Keep this draft across reload");
    await expect(page.getByTestId("cost-estimate")).toHaveText("8 tokens in");
    await expect.poll(sendFill).toBe(beforeFill);
    const after = await composer.boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
  });
});

test("bootstrap helper still talks to the API origin", async ({ page }) => {
  const response = page.waitForResponse(
    (r) => r.url() === `${BE_URL}/api/bootstrap` && r.request().method() === "GET",
  );
  await page.goto("/");
  expect((await response).status()).toBe(200);
});
