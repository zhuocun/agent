import { expect, test, type Page } from "./coverage-fixture";

import {
  answerAfterScripts,
  disableGlass,
  enableGlass,
  expectGlassOff,
  gotoWithGlass,
  setGlassToolToggle,
  STATUS_VIEW_CODE,
  waitForGlassAreas,
} from "./glass-helpers";
import {
  BE_URL,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

const AREA_MOUNTS = [
  "sidebar-glass",
  "command-palette-glass",
  "composer-glass",
  "slash-commands-popover-glass",
  "template-picker-popover-glass",
  "welcome-screen-glass",
  "ai-disclosure-glass",
  "typing-indicator-glass",
  "model-mode-picker-glass",
  "message-list-glass",
  "user-message-glass",
  "message-actions-glass",
  "assistant-message-glass",
  "markdown-renderer-glass",
  "markdown-link-glass",
  "reasoning-panel-glass",
  "attribution-row-glass",
  "follow-up-chips-glass",
  "ungrounded-marker-glass",
  "research-area-glass",
  "agentic-assistant-parts-glass",
  "subagent-panel-glass",
  "tool-part-glass",
  "tool-group-panel-glass",
  "web-search-panel-glass",
  "sources-panel-glass",
  "settings-dialog-glass",
  "spend-analytics-panel-glass",
  "usage-meter-glass",
  "byok-form-glass",
  "theme-toggle-glass",
  "memory-dialog-glass",
  "template-library-dialog-glass",
  "model-directory-dialog-glass",
  "shortcuts-dialog-glass",
  "activity-dialog-glass",
  "key-caps-glass",
  "auth-dialog-glass",
  "share-dialog-glass",
  "compare-view-glass",
  "compare-column-glass",
  "public-conversation-view-glass",
  "public-attribution-row-glass",
  "platform-status-view-glass",
] as const;

async function expectMount(page: Page, name: string): Promise<void> {
  await expect(
    page.locator(`[data-glass-mount="${name}"]`).first(),
  ).toBeAttached({ timeout: 15_000 });
}

async function expectNoMounts(page: Page): Promise<void> {
  await expect(page.locator("[data-glass-mount]")).toHaveCount(0);
}

function isConversationAreaRequest(url: string): boolean {
  return url.includes("conversation-area") && !url.includes("conversation-area-glass");
}

async function delayConversationArea(page: Page, delayMs: number): Promise<void> {
  await page.route("**/*", async (route) => {
    if (isConversationAreaRequest(route.request().url())) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    await route.continue();
  });
}

async function blockConversationArea(page: Page): Promise<void> {
  await page.route("**/*", async (route) => {
    if (isConversationAreaRequest(route.request().url())) {
      await route.abort();
      return;
    }
    await route.continue();
  });
}

async function send(page: Page, text: string): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  await field.fill(text);
  await page.getByTestId("composer-send").click();
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toBeVisible({ timeout: 15_000 });
  await expect(assistant).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
}

async function openChatMenu(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Chat menu" }).click();
}

async function openSettings(page: Page): Promise<void> {
  await waitForGlassAreas(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
}

async function openSignIn(page: Page): Promise<void> {
  await waitForGlassAreas(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign in" }).click();
}

async function openShare(page: Page): Promise<void> {
  await waitForGlassAreas(page);
  const shareButton = page.getByRole("button", { name: "Share chat" });
  if (await shareButton.isVisible()) {
    await shareButton.click();
    return;
  }
  await openChatMenu(page);
  await page.getByRole("menuitem", { name: "Share chat" }).click();
}

async function enableWebSearch(page: Page): Promise<void> {
  await setGlassToolToggle(page, "web-search-toggle", true);
}

async function enableDeepResearch(page: Page): Promise<void> {
  await setGlassToolToggle(page, "deep-research-toggle", true);
}

async function collectMounted(page: Page): Promise<Set<string>> {
  const names = await page.locator("[data-glass-mount]").evaluateAll((nodes) =>
    nodes
      .map((node) => node.getAttribute("data-glass-mount"))
      .filter((name): name is string => !!name),
  );
  return new Set(names);
}

async function exerciseFlaggedSurfaces(page: Page): Promise<Set<string>> {
  const seen = new Set<string>();
  const remember = async () => {
    for (const name of await collectMounted(page)) seen.add(name);
  };

  await gotoWithGlass(page, "/");
  await waitForBootstrap(page);
  await expectMount(page, "welcome-screen-glass");
  await expectMount(page, "ai-disclosure-glass");
  await expectMount(page, "sidebar-glass");
  await expectMount(page, "composer-glass");
  await expectMount(page, "model-mode-picker-glass");
  await expectMount(page, "research-area-glass");
  await remember();

  await waitForGlassAreas(page);
  await page.keyboard.press("Control+K");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await expectMount(page, "command-palette-glass");
  await remember();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);

  const field = page.getByTestId("composer-textarea");
  await field.fill("/");
  await expectMount(page, "slash-commands-popover-glass");
  await remember();
  await field.fill("");

  await page.getByTestId("composer-more-actions").click();
  await page.getByTestId("composer-templates").click();
  await expectMount(page, "template-picker-popover-glass");
  await remember();
  await page.keyboard.press("Escape");

  await field.fill("glass mount welcome send");
  // The indicator leaves with the first text, so hold the send until it is seen.
  const messages = "**/api/conversations/*/messages";
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(messages, async (route) => {
    await held;
    await route.continue();
  });
  await page.getByTestId("composer-send").click();
  await expectMount(page, "typing-indicator-glass");
  await remember();
  release();
  const firstAnswer = page.getByTestId("assistant-message").last();
  await expect(firstAnswer).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
  await expectMount(page, "message-list-glass");
  await expectMount(page, "user-message-glass");
  await expectMount(page, "assistant-message-glass");
  await expectMount(page, "markdown-renderer-glass");
  await expectMount(page, "markdown-link-glass");
  await expectMount(page, "reasoning-panel-glass");
  await expectMount(page, "attribution-row-glass");
  await expectMount(page, "message-actions-glass");
  await expectMount(page, "follow-up-chips-glass");
  await remember();

  await openSignIn(page);
  await expectMount(page, "auth-dialog-glass");
  await remember();
  await page.keyboard.press("Escape");

  await signInAsNewAccount(page);
  await expect(page.locator("html")).toHaveAttribute("data-glass", "");
  await remember();

  await enableWebSearch(page);
  await send(page, "What is the latest on Playwright?");
  await expectMount(page, "sources-panel-glass");
  await expectMount(page, "web-search-panel-glass");
  await remember();

  await send(page, "FAIL_SEARCH: backend down");
  await expectMount(page, "ungrounded-marker-glass");
  await remember();

  await send(page, "TOOL_TIME: what time is it");
  await expectMount(page, "tool-part-glass");
  await remember();

  await send(page, "TOOL_MULTI: what time is it in two zones");
  await expectMount(page, "tool-group-panel-glass");
  await remember();

  await enableDeepResearch(page);
  await page.getByTestId("composer-textarea").fill("DEEP_RESEARCH: alpha topic | beta topic");
  await page.getByTestId("composer-send").click();
  const plan = page.getByTestId("assistant-message").last();
  await expect(plan).toHaveAttribute("data-status", "awaiting_approval", {
    timeout: 20_000,
  });
  await page.getByTestId("tool-approve").click();
  await expect(plan).toHaveAttribute("data-status", "done", { timeout: 30_000 });
  await expectMount(page, "subagent-panel-glass");
  await remember();

  await openSettings(page);
  // The wide glass dialog takes its section's name; signed in opens on Account.
  await expect(
    page.getByRole("dialog", { name: /^(Settings|Account)$/ }),
  ).toBeVisible();
  await expectMount(page, "settings-dialog-glass");
  await expectMount(page, "usage-meter-glass");
  await expectMount(page, "spend-analytics-panel-glass");
  await page.getByTestId("byok-section-toggle").click();
  await expectMount(page, "byok-form-glass");
  await expectMount(page, "theme-toggle-glass");
  await page.getByTestId("open-memory-button").click();
  await expectMount(page, "memory-dialog-glass");
  await remember();
  await page.getByTestId("open-templates-button").click();
  await expectMount(page, "template-library-dialog-glass");
  await remember();
  await page.getByTestId("open-model-directory-button").click();
  await expectMount(page, "model-directory-dialog-glass");
  await remember();
  await page.getByTestId("open-shortcuts-button").click();
  await expectMount(page, "shortcuts-dialog-glass");
  await expectMount(page, "key-caps-glass");
  await remember();
  await page.getByTestId("open-activity-button").click();
  await expectMount(page, "activity-dialog-glass");
  await remember();
  await page.keyboard.press("Escape");

  await openShare(page);
  await expectMount(page, "share-dialog-glass");
  await remember();
  await page.keyboard.press("Escape");

  await page.keyboard.press("Control+K");
  await page.getByPlaceholder("Search actions & chats…").fill("Compare");
  await page.getByRole("option", { name: "Compare models" }).click();
  await expectMount(page, "compare-view-glass");
  await expectMount(page, "compare-column-glass");
  await remember();

  const conversationId = await page.evaluate(() => {
    const row = document.querySelector("[data-conversation-id]");
    return row?.getAttribute("data-conversation-id") ?? "";
  });
  expect(conversationId).toBeTruthy();
  const shareResp = await page.request.post(
    `${BE_URL}/api/conversations/${conversationId}/share`,
  );
  expect(shareResp.ok()).toBe(true);
  const share = (await shareResp.json()) as { sharePath: string };
  await page.goto(`${share.sharePath}?glass=1`);
  await expect(page.locator("html")).toHaveAttribute("data-glass", "");
  await expectMount(page, "public-conversation-view-glass");
  await expectMount(page, "public-attribution-row-glass");
  await expectMount(page, "agentic-assistant-parts-glass");
  await remember();

  await answerAfterScripts(page, "**/api/status", [STATUS_VIEW_CODE]);
  await page.goto("/status?glass=1");
  await expect(page.locator("html")).toHaveAttribute("data-glass", "");
  await expectMount(page, "platform-status-view-glass");
  await remember();

  await page.goto("/glass-mount-missing-route?glass=1");
  await expect(page.locator("html")).toHaveAttribute("data-glass", "");
  await expect(
    page.getByRole("heading", { name: "Page Not Found", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Change theme" })).toBeVisible({
    timeout: 15_000,
  });
  await remember();

  return seen;
}

test.describe("glass area mounts", () => {
  test("flag on mounts every area glass file", async ({ page }) => {
    test.setTimeout(180_000);
    await enableGlass(page);
    const seen = await exerciseFlaggedSurfaces(page);
    const missing = AREA_MOUNTS.filter((name) => !seen.has(name));
    expect(missing, `unmounted glass files: ${missing.join(", ")}`).toEqual([]);
  });

  test("flag off never mounts an area glass file", async ({ page }) => {
    test.setTimeout(180_000);
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expectNoMounts(page);
    const flagOffField = page.getByTestId("composer-textarea");
    await expect(flagOffField).toHaveClass(/min-h-11/);
    await expect(flagOffField).toHaveClass(/px-2/);
    await expect(flagOffField).toHaveCSS("padding-left", "8px");
    await expect(flagOffField).toHaveCSS("padding-top", "8px");

    await page.keyboard.press("Control+K");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
    await expectNoMounts(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);

    await send(page, "flag off mount check");
    await expectNoMounts(page);

    await openSettings(page);
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expectNoMounts(page);
    await page.keyboard.press("Escape");

    await page.goto("/status");
    await expectGlassOff(page);
    await expectNoMounts(page);

    await page.goto("/glass-mount-missing-route");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expectGlassOff(page);
    await expectNoMounts(page);
  });

  test("composer keeps text, focus, and caret when composer glass arrives", async ({
    page,
  }) => {
    let releaseComposer: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      releaseComposer = resolve;
    });
    await page.route("**/*", async (route) => {
      const url = route.request().url();
      // Hold the script only. Holding the CSS chunk can stall data-app-ready
      // on the coverage webpack server, and the app never becomes ready.
      if (url.includes("composer-glass") && url.endsWith(".js")) {
        await held;
      }
      await route.continue();
    });
    await enableGlass(page);
    await page.goto("/?glass=1", { waitUntil: "domcontentloaded" });
    await waitForBootstrap(page);
    await expect(page.locator('[data-glass-mount="composer-glass"]')).toHaveCount(
      0,
    );

    const field = page.getByTestId("composer-textarea");
    await field.click();
    await field.fill("kept across composer glass");
    await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      area.setSelectionRange(5, 12);
      area.setAttribute("data-composer-hold", "1");
    });
    await expect(field).toBeFocused();

    releaseComposer?.();
    await expectMount(page, "composer-glass");
    await expect(field).toHaveAttribute("data-composer-hold", "1");
    await expect(field).toHaveValue("kept across composer glass");
    await expect(field).toBeFocused();
    const caret = await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      return { start: area.selectionStart, end: area.selectionEnd };
    });
    expect(caret).toEqual({ start: 5, end: 12 });
  });

  test("composer keeps IME composition when composer glass arrives", async ({
    page,
  }) => {
    let releaseComposer: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      releaseComposer = resolve;
    });
    await page.route("**/*", async (route) => {
      const url = route.request().url();
      // Hold the script only. Holding the CSS chunk can stall data-app-ready
      // on the coverage webpack server, and the app never becomes ready.
      if (url.includes("composer-glass") && url.endsWith(".js")) {
        await held;
      }
      await route.continue();
    });
    await enableGlass(page);
    await page.goto("/?glass=1", { waitUntil: "domcontentloaded" });
    await waitForBootstrap(page);

    const field = page.getByTestId("composer-textarea");
    await field.click();
    await field.evaluate((node) => {
      node.setAttribute("data-composer-hold", "1");
      node.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    });
    await field.fill("にほん");

    releaseComposer?.();
    await expectMount(page, "composer-glass");
    await expect(field).toHaveAttribute("data-composer-hold", "1");
    await expect(field).toHaveValue("にほん");
    await expect
      .poll(async () =>
        field.evaluate((node) => {
          const area = node as HTMLTextAreaElement;
          const card = area.parentElement;
          const toolbar = card?.querySelector("[data-composer-part='more']")
            ?.parentElement;
          const parts = toolbar
            ? [...toolbar.querySelectorAll("[data-composer-part]")].map(
                (part) => ({
                  name: part.getAttribute("data-composer-part"),
                  left: part.getBoundingClientRect().left,
                }),
              )
            : [];
          const byLeft = [...parts].sort((a, b) => a.left - b.left);
          return {
            sameNode: area.getAttribute("data-composer-hold") === "1",
            minHeight: getComputedStyle(area).minHeight,
            paddingLeft: getComputedStyle(area).paddingLeft,
            paddingTop: getComputedStyle(area).paddingTop,
            radius: card ? getComputedStyle(card).borderRadius : "",
            order: byLeft.map((part) => part.name).join(","),
          };
        }),
      )
      .toEqual({
        sameNode: true,
        minHeight: "auto",
        paddingLeft: "18px",
        paddingTop: "14px",
        radius: "26px",
        order: "more,picker,send",
      });
    await field.evaluate((node) => {
      node.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    });
    await expect(field).toBeFocused();
  });

  test("a failed composer glass chunk keeps the current composer", async ({
    page,
  }) => {
    await page.route("**/*", async (route) => {
      if (route.request().url().includes("composer-glass")) {
        await route.abort();
        return;
      }
      await route.continue();
    });
    await enableGlass(page);
    await page.goto("/?glass=1", { waitUntil: "domcontentloaded" });
    await waitForBootstrap(page);
    await expect(page.locator('[data-glass-mount="composer-glass"]')).toHaveCount(
      0,
    );
    const field = page.getByTestId("composer-textarea");
    await expect(field).toHaveClass(/min-h-11/);
    await expect(field).toHaveCSS("padding-left", "8px");
    await send(page, "composer fallback after a failed glass chunk");
    await expect(field).toBeVisible();
  });

  test("flag off first send and opening a chat survive a slow conversation chunk", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await delayConversationArea(page, 8_000);
    await disableGlass(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
      timeout: 20_000,
    });
    await expectGlassOff(page);
    await expect(page.getByText("This page couldn't load")).toHaveCount(0);

    await page.getByTestId("composer-textarea").fill("slow chunk first send");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "slow chunk first send",
      { timeout: 5_000 },
    );
    await expect(page.getByText("Got an idea?")).toHaveCount(0);
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toBeVisible({ timeout: 15_000 });
    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });

    const conversationId = await page.evaluate(() => {
      const row = document.querySelector("[data-conversation-id]");
      return row?.getAttribute("data-conversation-id") ?? "";
    });
    expect(conversationId).not.toEqual("");

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "", {
      timeout: 20_000,
    });
    const row = page.locator(`[data-conversation-id="${conversationId}"]`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.getByTestId("sidebar-conversation-link").click();
    await expect(page.getByTestId("user-message-text").first()).toHaveText(
      "slow chunk first send",
      { timeout: 5_000 },
    );
    await expect(page.getByText("Got an idea?")).toHaveCount(0);
    await expect(page.getByText("This page couldn't load")).toHaveCount(0);
  });

  test("flag off first send and opening a chat survive a blocked conversation chunk", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await blockConversationArea(page);
    await disableGlass(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.getByText("This page couldn't load")).toHaveCount(0);

    await send(page, "blocked chunk first send");
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "blocked chunk first send",
    );
    await expect(page.getByText("This page couldn't load")).toHaveCount(0);

    const conversationId = await page.evaluate(() => {
      const row = document.querySelector("[data-conversation-id]");
      return row?.getAttribute("data-conversation-id") ?? "";
    });
    expect(conversationId).not.toEqual("");

    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForBootstrap(page);
    await expect(page.getByText("This page couldn't load")).toHaveCount(0);
    const row = page.locator(`[data-conversation-id="${conversationId}"]`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.getByTestId("sidebar-conversation-link").click();
    await expect(page.getByTestId("user-message-text").first()).toHaveText(
      "blocked chunk first send",
      { timeout: 15_000 },
    );
    await expect(page.getByText("Got an idea?")).toHaveCount(0);
    await expect(page.getByText("This page couldn't load")).toHaveCount(0);
  });

});
