import type { APIResponse, Route } from "@playwright/test";

import { expect, test, type Page } from "./coverage-fixture";

import {
  answerAfterScripts,
  answerShareAfterGlassView,
  disableGlass,
  enableGlass,
  expectGlassOff,
  GLASS_VIEW_CODE,
  gotoWithGlass,
  MARKDOWN_RENDERER_CODE,
  scriptReceived,
  STATUS_VIEW_CODE,
} from "./glass-helpers";

const SHARE_TOKEN = "glass-share-token";
const LONG_TOKEN = "glass-long-share-token";

const PUBLIC_CONVERSATION = {
  id: "share-convo",
  title: "Shared planning notes",
  messages: [
    {
      id: "m1",
      role: "user",
      parts: [{ type: "text", text: "Hello from the shared page" }],
      createdAt: "2026-12-01T00:00:00.000Z",
    },
    {
      id: "m2",
      role: "assistant",
      status: "done",
      parts: [{ type: "text", text: "Here is the shared answer." }],
      createdAt: "2026-12-01T00:00:01.000Z",
      attribution: {
        requestedTierId: "fast",
        servedTierId: "fast",
        servedModelLabel: "DeepSeek Chat",
        isByok: false,
      },
    },
  ],
};

const CITED_CONVERSATION = {
  id: "cite-convo",
  title: "Cited shared chat",
  messages: [
    {
      id: "m1",
      role: "user",
      parts: [{ type: "text", text: "Where is the guide?" }],
      createdAt: "2026-12-01T00:00:00.000Z",
    },
    {
      id: "m2",
      role: "assistant",
      status: "done",
      parts: [
        { type: "text", text: "See the guide [1]." },
        {
          type: "sources",
          searched: true,
          items: [
            {
              id: 1,
              title: "Example guide",
              url: "https://example.com/docs",
              domain: "example.com",
            },
          ],
        },
      ],
      createdAt: "2026-12-01T00:00:01.000Z",
      attribution: {
        requestedTierId: "fast",
        servedTierId: "fast",
        servedModelLabel: "DeepSeek Chat",
        isByok: false,
      },
    },
  ],
};

const OPERATIONAL_STATUS = {
  status: "operational",
  windowSeconds: 900,
  sampleSize: 1284,
  errorCount: 3,
  updatedAt: "2026-12-01T12:34:00.000Z",
};

async function stubShare(
  page: Page,
  token: string,
  body: unknown,
  status = 200,
): Promise<void> {
  await page.route(`**/api/share/${token}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
}

async function measureBox(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((node) => {
    const box = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      width: box.width,
      height: box.height,
      top: box.top,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      borderRadius: style.borderRadius,
      maxWidth: style.maxWidth,
    };
  });
}

test.describe("glass full pages", () => {
  test("flag off keeps the current share, status and not-found pages", async ({
    page,
  }) => {
    await disableGlass(page);
    await stubShare(page, SHARE_TOKEN, PUBLIC_CONVERSATION);
    await page.goto(`/share/${SHARE_TOKEN}`);
    await expectGlassOff(page);
    await expect(page.locator("[data-glass-mount]")).toHaveCount(0);
    await expect(page.getByTestId("public-conversation-title")).toBeVisible();

    await page.goto("/status");
    await expectGlassOff(page);
    await expect(page.getByTestId("platform-status")).toBeVisible({
      timeout: 15_000,
    });

    await page.goto("/this-page-does-not-exist");
    await expectGlassOff(page);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByText("404")).toBeVisible();
  });

  test("shared chat matches the glass header and hides cost", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, PUBLIC_CONVERSATION);
    await answerShareAfterGlassView(page);
    await gotoWithGlass(page, `/share/${SHARE_TOKEN}`);
    await expect(
      page.locator('[data-glass-mount="public-conversation-view-glass"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("public-conversation-title")).toHaveText(
      "Shared planning notes",
    );
    await expect(page.getByTestId("public-user-message")).toContainText(
      "Hello from the shared page",
    );
    await expect(page.getByTestId("public-attribution")).toContainText(
      "Answered with DeepSeek Chat",
    );
    const bodyText = (await page.locator("body").innerText()) ?? "";
    expect(bodyText).not.toMatch(/\$\s?\d/);
    await expect(page.getByTestId("composer-textarea")).toHaveCount(0);

    const lockup = await measureBox(page, ".fp-lock img.fp-lock-light");
    expect(lockup.height).toBeGreaterThanOrEqual(23);
    expect(lockup.height).toBeLessThanOrEqual(25);
    expect(lockup.width).toBeLessThanOrEqual(132);

    const column = await measureBox(page, ".fp-col");
    expect(column.maxWidth).toBe("680px");

    const title = await measureBox(page, "[data-testid='public-conversation-title']");
    expect(title.fontSize).toBe("23px");

    const theme = page.getByRole("button", { name: "Change theme" });
    await expect(theme).toBeVisible();
    const themeBox = await theme.boundingBox();
    expect(themeBox?.height).toBeGreaterThanOrEqual(35);
    await theme.click();
    await expect(page.getByRole("menuitemradio", { name: "Light" })).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "Dark" })).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "System" })).toBeVisible();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("phone shared chat hides the header label and uses New Chat", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, PUBLIC_CONVERSATION);
    await answerShareAfterGlassView(page);
    await gotoWithGlass(page, `/share/${SHARE_TOKEN}`);
    await expect(page.getByTestId("public-conversation-title")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator(".fp-head-label")).toBeHidden();
    await expect(page.getByRole("button", { name: "New Chat" })).toBeVisible();
    const title = await measureBox(page, "[data-testid='public-conversation-title']");
    expect(title.fontSize).toBe("28px");
    const theme = page.getByRole("button", { name: "Change theme" });
    const themeBox = await theme.boundingBox();
    expect(themeBox?.height).toBeGreaterThanOrEqual(43);
  });

  test("a removed share link shows the glass empty state", async ({ page }) => {
    await enableGlass(page);
    await stubShare(
      page,
      "missing-token",
      { error: { code: "NOT_FOUND", title: "Missing", body: "gone" } },
      404,
    );
    await answerShareAfterGlassView(page);
    await gotoWithGlass(page, "/share/missing-token");
    await expect(
      page.locator('[data-glass-mount="public-conversation-view-glass"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("public-unavailable")).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "This Shared Conversation Is No Longer Available",
      }),
    ).toBeVisible();
    await expect(
      page.locator(".fp-head").getByRole("button", {
        name: "Start Your Own Chat",
      }),
    ).toBeVisible();
  });

  test("status page keeps the heading sentence, date and appearance menu", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await page.route("**/api/status", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(OPERATIONAL_STATUS),
      });
    });
    await answerAfterScripts(page, "**/api/status", [STATUS_VIEW_CODE]);
    await gotoWithGlass(page, "/status");
    const status = page.getByTestId("platform-status");
    await expect(status).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole("heading", { name: "All Systems Operational" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Recent requests are completing normally. There are no known platform issues right now.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Recent Requests", { exact: true })).toBeVisible();
    await expect(page.getByText(/Updated /)).toBeVisible();
    await page.getByRole("button", { name: "Change theme" }).click();
    await expect(page.getByRole("menuitemradio", { name: "System" })).toBeVisible();
  });

  test("not found uses the glass header and Page Not Found heading", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page, "/this-page-does-not-exist");
    await expect(
      page.getByRole("heading", { name: "Page Not Found", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("404")).toBeHidden();
    await expect(
      page.getByRole("link", { name: "Glassbell home" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Change theme" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole("link", { name: "Back to Chat", exact: true }),
    ).toBeVisible();
  });

  test("not found is the glass page before its scripts run and keeps focus", async ({
    page,
  }) => {
    await enableGlass(page);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/_next/static/**/*.js*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/this-page-does-not-exist?glass=1", {
      waitUntil: "commit",
    });
    await expect(
      page.getByRole("heading", { name: "Page Not Found", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    const back = page.getByRole("link", { name: "Back to Chat", exact: true });
    await back.focus();
    const node = (await back.elementHandle())!;
    release();
    // The button needs scripts, so by now the page has run them.
    await expect(page.getByRole("button", { name: "Change theme" })).toBeVisible({
      timeout: 15_000,
    });
    expect(await node.evaluate((el) => el === document.activeElement)).toBe(true);
  });

  test("print keeps the shared title and messages and hides the header", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, PUBLIC_CONVERSATION);
    await answerShareAfterGlassView(page);
    await gotoWithGlass(page, `/share/${SHARE_TOKEN}`);
    await expect(page.getByTestId("public-conversation-title")).toBeVisible({
      timeout: 15_000,
    });
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".fp-head")).toBeHidden();
    await expect(page.getByTestId("public-conversation-title")).toBeVisible();
    await expect(page.getByTestId("public-user-message")).toBeVisible();
    await expect(page.getByTestId("public-assistant-answer")).toBeVisible();
  });

  test("a long shared chat renders every turn", async ({ page }) => {
    const messages = Array.from({ length: 40 }, (_, index) => {
      const n = index + 1;
      if (n % 2 === 1) {
        return {
          id: `u${n}`,
          role: "user",
          parts: [{ type: "text", text: `Question ${n}` }],
          createdAt: "2026-12-01T00:00:00.000Z",
        };
      }
      return {
        id: `a${n}`,
        role: "assistant",
        status: "done",
        parts: [{ type: "text", text: `Answer ${n}` }],
        createdAt: "2026-12-01T00:00:01.000Z",
        attribution: {
          requestedTierId: "fast",
          servedTierId: "fast",
          servedModelLabel: "DeepSeek Chat",
          isByok: false,
        },
      };
    });
    await enableGlass(page);
    await stubShare(page, LONG_TOKEN, {
      id: "long-convo",
      title: "Long shared chat",
      messages,
    });
    await answerShareAfterGlassView(page);
    await gotoWithGlass(page, `/share/${LONG_TOKEN}`);
    await expect(
      page.locator('[data-glass-mount="public-conversation-view-glass"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("public-conversation-title")).toBeVisible();
    await expect(page.getByTestId("public-user-message")).toHaveCount(20);
    await expect(page.getByTestId("public-assistant-message")).toHaveCount(20);
    await expect(page.getByText("Answer 40")).toBeAttached();
    await page.getByText("Answer 40").scrollIntoViewIfNeeded();
    await expect(page.getByText("Answer 40")).toBeVisible();
  });

  test("a citation opens the source list and moves focus to that source", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, CITED_CONVERSATION);
    await answerShareAfterGlassView(page);
    await gotoWithGlass(page, `/share/${SHARE_TOKEN}`);
    const citation = page.getByTestId("citation-marker").first();
    await expect(citation).toBeVisible({ timeout: 15_000 });
    await citation.click();
    const source = page.getByTestId("source-card").first();
    await expect(source).toBeVisible();
    await expect(source).toBeFocused();
  });

  // A script can still be in flight when a test ends.
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  // Intercepts the scripts that contain `marker`. They are found by content,
  // because Turbopack also names a chunk the page needs to hydrate after the
  // glass view's module.
  async function onScript(
    page: Page,
    marker: string,
    handle: (route: Route, response: APIResponse) => Promise<void>,
  ): Promise<void> {
    await page.route("**/_next/static/**/*.js*", async (route) => {
      const response = await route.fetch();
      if ((await response.text()).includes(marker)) {
        await handle(route, response);
      } else {
        await route.fulfill({ response });
      }
    });
  }

  function countReads(page: Page, path: string): () => number {
    let reads = 0;
    page.on("request", (request) => {
      if (request.url().endsWith(path)) reads += 1;
    });
    return () => reads;
  }

  test("the old shared page is not usable while the glass code loads", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, CITED_CONVERSATION);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await onScript(page, GLASS_VIEW_CODE, async (route, response) => {
      await held;
      await route.fulfill({ response });
    });
    const reads = countReads(page, `/api/share/${SHARE_TOKEN}`);
    const answered = page.waitForResponse(`**/api/share/${SHARE_TOKEN}`);
    await page.goto(`/share/${SHARE_TOKEN}?glass=1`, { waitUntil: "commit" });
    await answered;
    await expect(
      page.getByRole("status").filter({ hasText: "Loading shared conversation" }),
    ).toBeVisible();
    // The answer is already here, and still nothing of the chat is on screen.
    await page.waitForTimeout(500);
    await expect(page.getByTestId("citation-marker")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Start your own chat" }),
    ).toBeHidden();

    release();
    await page.getByTestId("citation-marker").first().click();
    await expect(page.getByTestId("source-card").first()).toBeFocused();
    expect(reads()).toBe(1);
  });

  async function holdGlassViewScript(page: Page): Promise<() => void> {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await onScript(page, GLASS_VIEW_CODE, async (route, response) => {
      await held;
      await route.fulfill({ response });
    });
    return release;
  }

  test("late glass code leaves the old shared page in place", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, CITED_CONVERSATION);
    const release = await holdGlassViewScript(page);
    const reads = countReads(page, `/api/share/${SHARE_TOKEN}`);
    await page.goto(`/share/${SHARE_TOKEN}?glass=1`, { waitUntil: "commit" });
    await page
      .getByTestId("citation-marker")
      .first()
      .click({ timeout: 15_000 });
    const source = page.getByTestId("source-card").first();
    await expect(source).toBeVisible();

    release();
    await page.waitForLoadState("load");
    // Long enough for the released code to have replaced the page.
    await page.waitForTimeout(1500);
    await expect(
      page.locator('[data-glass-mount="public-conversation-view-glass"]'),
    ).toHaveCount(0);
    await expect(source).toBeVisible();
    expect(reads()).toBe(1);
  });

  test("late glass code still lets a dead link explain itself", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubShare(
      page,
      SHARE_TOKEN,
      { error: { code: "NOT_FOUND", title: "Not found", body: "gone" } },
      404,
    );
    await holdGlassViewScript(page);
    await page.goto(`/share/${SHARE_TOKEN}?glass=1`, { waitUntil: "commit" });
    await expect(
      page.getByText("This shared conversation is no longer available"),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("a slow chat keeps the grey bars until the glass page has it", async ({
    page,
  }) => {
    await enableGlass(page);
    // Count frames with neither the bars nor the chat, once the bars are up.
    await page.addInitScript(() => {
      const state = window as unknown as { emptyFrames: number };
      state.emptyFrames = 0;
      let waited = false;
      const sample = () => {
        const bars = document.querySelector(".glass-wait-bars");
        const chat = document.querySelector(
          '[data-testid="public-user-message"]',
        );
        if (bars) waited = true;
        else if (waited && !chat) state.emptyFrames += 1;
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    let answer: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route(`**/api/share/${SHARE_TOKEN}`, async (route) => {
      await held;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(CITED_CONVERSATION),
      });
    });
    let codeIn = false;
    void scriptReceived(page, GLASS_VIEW_CODE).then(() => {
      codeIn = true;
    });
    await page.goto(`/share/${SHARE_TOKEN}?glass=1`, { waitUntil: "commit" });
    await expect.poll(() => codeIn, { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(500);
    await expect(page.locator(".glass-wait-bars")).toBeVisible();
    await expect(
      page.locator('[data-glass-mount="public-conversation-view-glass"]'),
    ).toHaveCount(0);

    answer();
    await expect(page.locator(".fp-bubble")).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { emptyFrames: number }).emptyFrames,
      ),
    ).toBe(0);
  });

  test("a slow markdown renderer holds the glass page only for the limit", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, CITED_CONVERSATION);
    const codeIn = scriptReceived(page, GLASS_VIEW_CODE);
    await page.route(`**/api/share/${SHARE_TOKEN}`, async (route) => {
      await codeIn;
      await route.fallback();
    });
    await onScript(page, MARKDOWN_RENDERER_CODE, () => new Promise(() => {}));
    const answered = page.waitForResponse(`**/api/share/${SHARE_TOKEN}`, {
      timeout: 15_000,
    });
    await page.goto(`/share/${SHARE_TOKEN}?glass=1`, { waitUntil: "commit" });
    await answered;
    const view = page.locator(
      '[data-glass-mount="public-conversation-view-glass"]',
    );
    // Shorter than the 20 s after which the renderer's load gives up.
    await expect(view).toBeVisible({ timeout: 8_000 });
    await expect(page.locator("[data-markdown-pending]")).toHaveCount(1);
  });

  test("the old shared page stands in when the glass code fails", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, CITED_CONVERSATION);
    await onScript(page, GLASS_VIEW_CODE, (route) => route.abort("failed"));
    const reads = countReads(page, `/api/share/${SHARE_TOKEN}`);
    await page.goto(`/share/${SHARE_TOKEN}?glass=1`);
    await page.getByTestId("citation-marker").first().click();
    await expect(page.getByTestId("source-card").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Start your own chat" }),
    ).toBeVisible();
    await expect(
      page.locator('[data-glass-mount="public-conversation-view-glass"]'),
    ).toHaveCount(0);
    expect(reads()).toBe(1);
  });

  test("shared chat loading and fetch error keep the header and retry", async ({
    page,
  }) => {
    await enableGlass(page);
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let mode: "hold" | "fail" | "ok" = "hold";
    await page.route(`**/api/share/${SHARE_TOKEN}`, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (mode === "hold") await held;
      if (mode !== "ok") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: { code: "INTERNAL", title: "Error", body: "fail" },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(PUBLIC_CONVERSATION),
      });
    });
    const { scriptsIn } = await answerShareAfterGlassView(page);
    await gotoWithGlass(page, `/share/${SHARE_TOKEN}`);
    // The glass view takes the page once the chat is in, so the wait is the old
    // page's loading state.
    await expect(
      page.getByRole("status").filter({ hasText: "Loading shared conversation" }),
    ).toHaveCount(1);
    await expect(page.locator(".glass-wait-bars")).toBeVisible();
    await expect(
      page.locator('[data-glass-mount="public-conversation-view-glass"]'),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Start your own chat" }),
    ).toBeHidden();
    mode = "fail";
    // The answer below should not also have to wait for the scripts.
    await scriptsIn;
    release?.();
    await expect(
      page.getByRole("heading", { name: "Couldn't Load This Conversation" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Something went wrong reaching the server. Check your connection and try again.",
      ),
    ).toBeVisible();
    await expect(
      page.locator(".fp-head").getByRole("button", {
        name: "Start Your Own Chat",
      }),
    ).toHaveCount(0);
    await expect(
      page.locator(".fp-head").getByRole("button", { name: "New Chat" }),
    ).toHaveCount(0);
    mode = "ok";
    await page.getByRole("button", { name: "Try Again" }).click();
    await expect(page.getByTestId("public-conversation-title")).toHaveText(
      "Shared planning notes",
    );
    await expect(
      page.locator(".fp-head").getByRole("button", {
        name: "Start Your Own Chat",
      }),
    ).toBeVisible();
  });

  test("status loading and fetch error keep the header and retry", async ({
    page,
  }) => {
    await enableGlass(page);
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let mode: "hold" | "fail" | "ok" = "hold";
    await page.route("**/api/status", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (mode === "hold") await held;
      if (mode !== "ok") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: { code: "INTERNAL", title: "Error", body: "fail" },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(OPERATIONAL_STATUS),
      });
    });
    const { scriptsIn } = await answerAfterScripts(page, "**/api/status", [
      STATUS_VIEW_CODE,
    ]);
    await gotoWithGlass(page, "/status");
    // The glass view takes the page once the status is in, so the wait is the
    // old page's loading state.
    await expect(
      page.getByRole("status").filter({ hasText: "Loading platform status" }),
    ).toHaveCount(1);
    await expect(page.locator(".glass-wait-bars")).toBeVisible();
    await expect(
      page.locator('[data-glass-mount="platform-status-view-glass"]'),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Back to chat" }),
    ).toBeHidden();
    mode = "fail";
    // The answer below should not also have to wait for the script.
    await scriptsIn;
    release?.();
    await expect(
      page.getByRole("heading", { name: "Couldn't Load Platform Status" }),
    ).toBeVisible();
    await expect(page.locator(".fp-head")).toBeVisible();
    mode = "ok";
    await page.getByRole("button", { name: "Try Again" }).click();
    await expect(
      page.getByRole("heading", { name: "All Systems Operational" }),
    ).toBeVisible();
  });

  async function stubStatus(page: Page): Promise<void> {
    await page.route("**/api/status", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(OPERATIONAL_STATUS),
      }),
    );
  }

  for (const { name, viewport, hasTouch, path = "/status" } of [
    { name: "390 touch", viewport: { width: 390, height: 844 }, hasTouch: true },
    {
      name: "390 touch, large text",
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      path: "/status?text=AX3",
    },
    {
      name: "1280 mouse",
      viewport: { width: 1280, height: 800 },
      hasTouch: false,
    },
  ]) {
    test.describe(name, () => {
      test.use({ viewport, hasTouch });

      test("the glass status page takes the one answer and keeps the card in place", async ({
        page,
      }) => {
        await enableGlass(page);
        await stubStatus(page);
        await answerAfterScripts(page, "**/api/status", [STATUS_VIEW_CODE]);
        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route("**/api/status", async (route) => {
          await held;
          await route.fallback();
        });
        const reads = countReads(page, "/api/status");
        await gotoWithGlass(page, path);
        // The runtime sets the text size, so measure once it has.
        await expect(page.locator("html")).toHaveAttribute("data-glass-text", /./);
        const bar = page.locator(".glass-wait-bars .status-wait-card");
        await expect(bar).toBeVisible();
        const waiting = (await bar.boundingBox())!;
        release();
        const card = page.locator(".fp-status-card");
        await expect(card).toBeVisible({ timeout: 15_000 });
        const loaded = (await card.boundingBox())!;
        expect(Math.abs(loaded.y - waiting.y)).toBeLessThanOrEqual(2);
        expect(Math.abs(loaded.height - waiting.height)).toBeLessThanOrEqual(2);
        await page.waitForTimeout(500);
        expect(reads()).toBe(1);
      });
    });
  }

  test("the old status page stands in when the glass code fails", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubStatus(page);
    await onScript(page, STATUS_VIEW_CODE, (route) => route.abort("failed"));
    const reads = countReads(page, "/api/status");
    // With the clock stopped the 4 s limit never runs out, so only the failure
    // itself can bring the old page back.
    await page.clock.install({ time: new Date("2026-12-01T12:00:00Z") });
    await page.clock.pauseAt(new Date("2026-12-01T12:00:01Z"));
    await gotoWithGlass(page, "/status");
    await expect(
      page.getByRole("heading", { name: "All systems operational" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole("button", { name: "Back to chat" }),
    ).toBeVisible();
    await expect(
      page.locator('[data-glass-mount="platform-status-view-glass"]'),
    ).toHaveCount(0);
    expect(reads()).toBe(1);
  });

  test("a late glass status page never replaces the old one", async ({
    page,
  }) => {
    await enableGlass(page);
    await stubStatus(page);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await onScript(page, STATUS_VIEW_CODE, async (route, response) => {
      await held;
      await route.fulfill({ response });
    });
    const codeIn = scriptReceived(page, STATUS_VIEW_CODE);
    await page.goto("/status?glass=1", { waitUntil: "commit" });
    const old = page.getByRole("heading", { name: "All systems operational" });
    await expect(old).toBeVisible({ timeout: 15_000 });
    release();
    await codeIn;
    await page.waitForTimeout(1000);
    await expect(old).toBeVisible();
    await expect(
      page.locator('[data-glass-mount="platform-status-view-glass"]'),
    ).toHaveCount(0);
  });

  // The boot script and glass.css size the text, so the runtime is never needed
  // for the first paint.
  const holdGlassRuntime = (page: Page) =>
    page.route("**/glass-runtime.js", () => new Promise(() => {}));

  test.describe("text size at the first paint", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("the not-found and status pages start at AX3", async ({ page }) => {
      await holdGlassRuntime(page);
      await page.route("**/api/status", () => new Promise(() => {}));
      await page.goto("/this-page-does-not-exist?glass=1&text=AX3", {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator("main h1")).toHaveCSS("font-size", "44px");
      await page.goto("/status?glass=1&text=AX3", {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator(".status-wait-hero .t-t1")).toHaveCSS(
        "font-size",
        "48px",
      );
      await expect(page.locator("html")).toHaveClass(/(^| )ax( |$)/);
    });

    test.describe("on an iPhone", () => {
      test.use({
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      });

      test("the body size picks the step", async ({ page }) => {
        // Only an iPhone knows `-apple-system-body`, so answer for the probe.
        await page.addInitScript(() => {
          const size = new URLSearchParams(location.search).get("probe");
          const real = window.getComputedStyle;
          window.getComputedStyle = (el, pseudo) =>
            el.tagName === "SPAN" && el.parentNode === document.documentElement
              ? ({ fontSize: `${size}px` } as CSSStyleDeclaration)
              : real.call(window, el, pseudo);
        });
        await holdGlassRuntime(page);
        // 17 is L and 40 is AX3. The rest are the other accessibility sizes,
        // and 23, the largest below them.
        for (const size of [17, 40, 23, 28, 33, 47, 53]) {
          await page.goto(
            `/this-page-does-not-exist?glass=1&probe=${size}`,
            { waitUntil: "domcontentloaded" },
          );
          const root = page.locator("html");
          await expect(root).toHaveCSS("--bd", `${size}px`);
          await expect(root).toHaveClass(
            size >= 28 ? /(^| )ax( |$)/ : /^(?!.*(^| )ax( |$))/,
          );
        }
      });
    });
  });

  test("tablet keeps the shared-chat header label and wide action", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, PUBLIC_CONVERSATION);
    await answerShareAfterGlassView(page);
    await gotoWithGlass(page, `/share/${SHARE_TOKEN}`);
    await expect(page.getByTestId("public-conversation-title")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator(".fp-head-label")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Start Your Own Chat" }),
    ).toBeVisible();
  });

  test("appearance menu works from the keyboard and in dark mode", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await enableGlass(page);
    await stubShare(page, SHARE_TOKEN, PUBLIC_CONVERSATION);
    await answerShareAfterGlassView(page);
    await gotoWithGlass(page, `/share/${SHARE_TOKEN}`);
    await expect(
      page.locator('[data-glass-mount="public-conversation-view-glass"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("public-conversation-title")).toBeVisible();
    const theme = page.getByRole("button", { name: "Change theme" });
    await expect(theme).toBeVisible();
    await theme.focus();
    await expect(theme).toBeFocused();
    await theme.press("ArrowDown");
    await expect(page.getByRole("menuitemradio", { name: "Light" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Change theme" }).click();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator(".fp-lock-dark")).toBeVisible();
    await expect(page.locator(".fp-lock-light")).toBeHidden();
  });
});
