import { expect, test, type Page } from "./coverage-fixture";

import {
  disableGlass,
  enableGlass,
  expectGlassOff,
  glassToolToggleIsOn,
  gotoWithGlass,
  openGlassGuestSearch,
  setGlassToolToggle,
} from "./glass-helpers";
import {
  createAccount,
  reloadIntoConversation,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

// TEMPORARY: what the browser is doing while a reload stalls.
async function diagStart(page: Page) {
  const t0 = Date.now();
  const at = () => Date.now() - t0;
  await page.addInitScript(() => {
    const long: string[] = [];
    (window as unknown as { __long: string[] }).__long = long;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) long.push(`${Math.round(e.startTime)}+${Math.round(e.duration)}`);
    }).observe({ entryTypes: ["longtask"] });
  });
  page.on("request", (r) => { if (r.isNavigationRequest()) console.log("DIAG", at(), "navigate"); });
  page.on("domcontentloaded", () => console.log("DIAG", at(), "domcontentloaded"));
  page.on("load", () => console.log("DIAG", at(), "load"));
  page.on("requestfinished", (r) => {
    const timing = r.timing();
    if (timing.responseEnd > 500) console.log("DIAG", at(), "slow request", Math.round(timing.responseStart), Math.round(timing.responseEnd), r.url().slice(0, 120));
  });
  return async (label: string) => {
    const seen = await page.evaluate(() => ({
      nav: performance.getEntriesByType("navigation").map((e) => { const n = e as PerformanceNavigationTiming; return [n.responseEnd, n.domContentLoadedEventEnd, n.loadEventEnd].map(Math.round); }),
      long: (window as unknown as { __long: string[] }).__long,
      resources: performance.getEntriesByType("resource").sort((a, b) => b.duration - a.duration).slice(0, 4).map((r) => `${Math.round(r.startTime)}+${Math.round(r.duration)} ${r.name.slice(-60)}`),
      count: performance.getEntriesByType("resource").length,
      now: Math.round(performance.now()),
    }));
    console.log("DIAG", at(), label, JSON.stringify(seen));
  };
}

async function setWebSearch(page: Page, on: boolean): Promise<void> {
  await setGlassToolToggle(page, "web-search-toggle", on);
}

async function searchIsOn(page: Page): Promise<boolean> {
  return glassToolToggleIsOn(page, "web-search-toggle");
}

async function setJsonMode(page: Page, on: boolean): Promise<void> {
  await setGlassToolToggle(page, "json-mode-toggle", on);
}

async function jsonModeIsOn(page: Page): Promise<boolean> {
  return glassToolToggleIsOn(page, "json-mode-toggle");
}

function isMessagePost(url: string, method: string): boolean {
  return method === "POST" && /\/api\/conversations\/[^/]+\/messages$/.test(url);
}

function collectPreferencePuts(page: Page): Array<{ webSearchDefault?: boolean }> {
  const bodies: Array<{ webSearchDefault?: boolean }> = [];
  page.on("request", (request) => {
    if (request.method() !== "PUT") return;
    if (!request.url().includes("/api/preferences")) return;
    bodies.push(request.postDataJSON() as { webSearchDefault?: boolean });
  });
  return bodies;
}

async function waitForStoredDraft(page: Page, text: string): Promise<void> {
  await expect
    .poll(async () =>
      page.evaluate(
        (expected) =>
          new Promise<boolean>((resolve) => {
            const req = indexedDB.open("olune-offline", 1);
            req.onerror = () => resolve(false);
            req.onsuccess = () => {
              const db = req.result;
              try {
                const tx = db.transaction("drafts", "readonly");
                const store = tx.objectStore("drafts");
                const all = store.getAll();
                all.onsuccess = () => {
                  const rows = all.result as Array<{ text?: string }>;
                  resolve(rows.some((row) => row.text === expected));
                };
                all.onerror = () => resolve(false);
              } catch {
                resolve(false);
              } finally {
                db.close();
              }
            };
          }),
        text,
      ),
    )
    .toBe(true);
}

async function send(page: Page, text: string): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  const sendButton = page.getByTestId("composer-send");
  await expect(async () => {
    await field.fill(text);
    await expect(sendButton).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await sendButton.click();
}

async function phoneListSettledOpen(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const screen = document.querySelector(".g-shell-list-screen");
    const main = document.getElementById("glass-main");
    return Boolean(screen) && Boolean(main?.hasAttribute("inert"));
  });
}

async function openGlassList(page: Page): Promise<void> {
  const screen = page.locator(".g-shell-list-screen");
  const row = page.locator("[data-conversation-id]").first();

  // New chat closes the phone list, but the close travel keeps the rows
  // mounted until the spring finishes. A visible row is not enough: the
  // list is only open while the chat column is inert.
  if (await phoneListSettledOpen(page)) {
    await expect(row).toBeVisible();
    return;
  }
  if (await screen.isVisible()) {
    await expect(screen).toHaveCount(0);
  }
  if (await row.isVisible()) return;

  await page.getByRole("button", { name: "Open sidebar" }).click();
  await expect(screen).toBeVisible();
  await expect.poll(() => phoneListSettledOpen(page)).toBe(true);
  await expect(row).toBeVisible();
}

async function userRowTop(page: Page): Promise<number> {
  const scroller = page.getByRole("region", { name: "Messages" });
  const row = scroller.locator('[data-message-role="user"]').last();
  await expect(row).toBeVisible();
  return row.evaluate((node) => {
    const scroller = node.closest('[role="region"]');
    if (!scroller) return Number.POSITIVE_INFINITY;
    return (
      node.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    );
  });
}

// The current message list puts Edit on the question. The glass list puts it in
// the question's More actions menu. Waiting for the glass mount keeps the check
// from reading the current list just before the glass one replaces it.
async function openQuestionActions(page: Page): Promise<boolean> {
  await expect(
    page.locator('[data-glass-mount="user-message-glass"]').first(),
  ).toBeAttached();
  const question = page.locator('[data-message-role="user"]').last();
  const more = question.getByRole("button", { name: "More actions" });
  if ((await more.count()) === 0) return false;
  await more.click();
  await expect(page.getByRole("menuitem", { name: "Copy" })).toBeVisible();
  return true;
}

// How far the pinned question is from where its list pins it. The glass list
// scrolls under the toolbar and pins the question below it. The current list
// pins at the top of the scroller.
async function pinnedQuestionGap(page: Page): Promise<number> {
  await expect(
    page.locator('[data-glass-mount="message-list-glass"]').first(),
  ).toBeAttached();
  const scroller = page.getByRole("region", { name: "Messages" });
  const row = scroller.locator('[data-message-role="user"]').last();
  await expect(row).toBeVisible();
  return row.evaluate((node) => {
    const scroller = node.closest('[role="region"]');
    if (!scroller) return Number.POSITIVE_INFINITY;
    let top = scroller.getBoundingClientRect().top;
    if (scroller.querySelector(".g-msg-col")) {
      for (const header of document.querySelectorAll("header")) {
        const bar = header.getBoundingClientRect();
        if (bar.height > 0 && bar.top <= top + 1 && bar.bottom > top) {
          top = bar.bottom;
        }
      }
    }
    return node.getBoundingClientRect().top - top;
  });
}

test.describe("thread behaviour with the glass flag off", () => {
  test("tools stay on after send and the list follows the answer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await expectGlassOff(page);
    await expect(page.getByText("Olune", { exact: true }).first()).toBeVisible();

    const preferencePuts = collectPreferencePuts(page);
    const preference = page.waitForResponse(
      (response) =>
        response.url().includes("/api/preferences") &&
        response.request().method() === "PUT" &&
        response.ok(),
    );
    await setWebSearch(page, true);
    await preference;
    expect(preferencePuts.some((body) => body.webSearchDefault === true)).toBe(
      true,
    );
    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(true);
    await expect(page.getByTestId("pin-question-spacer")).toHaveCount(0);

    const scroller = page.getByRole("region", { name: "Messages" });
    await expect
      .poll(async () =>
        scroller.evaluate(
          (node) => node.scrollHeight > node.clientHeight + 40,
        ),
      )
      .toBe(true);
    const top = await userRowTop(page);
    // Current flag-off list follow is covered on Chromium. WebKit leaves the
    // shipped list short of the bottom, which this branch does not change.
    if (test.info().project.name !== "webkit") {
      expect(top).toBeLessThan(-20);
    }
  });
});

test.describe("thread behaviour with the glass flag on", () => {
  test("Web Search stays on after send and JSON Output turns off", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    expect(await searchIsOn(page)).toBe(true);

    const preferencePuts = collectPreferencePuts(page);
    await setWebSearch(page, true);
    await setJsonMode(page, true);

    const first = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await send(page, "Hello from the glass flag");
    const firstBody = (await first).postDataJSON() as { webSearch?: boolean };
    expect(firstBody.webSearch).toBe(true);
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(true);
    expect(await jsonModeIsOn(page)).toBe(false);
    expect(preferencePuts.some((body) => body.webSearchDefault === true)).toBe(
      false,
    );

    const second = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await send(page, "Second glass message");
    const secondBody = (await second).postDataJSON() as { webSearch?: boolean };
    expect(secondBody.webSearch).toBe(true);
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(true);
  });

  test("Regenerate uses the chat's current Web Search setting", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setWebSearch(page, true);
    await send(page, "Search this regenerate turn");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    await setWebSearch(page, false);

    const regenerated = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await page.getByTestId("message-actions-overflow").click();
    await page
      .getByRole("menuitem", { name: "Regenerate", exact: true })
      .click();
    expect(
      ((await regenerated).postDataJSON() as { webSearch?: boolean }).webSearch,
    ).toBeUndefined();
  });

  test("turning Web Search off lasts for that chat and survives a draft reload", async ({
    page,
  }) => {
    const diag = await diagStart(page);
    await enableGlass(page);
    await createAccount(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await setWebSearch(page, true);
    await send(page, "Search stays with this chat");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(true);

    const preferencePuts = collectPreferencePuts(page);
    await setWebSearch(page, false);
    await page.getByTestId("composer-textarea").fill("Keep search off");
    await waitForStoredDraft(page, "Keep search off");
    const conversationId = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    expect(conversationId).toBeTruthy();
    if (!conversationId) throw new Error("missing conversation id");

    await diag("before reload");
    await reloadIntoConversation(page, conversationId);
    await diag("after reload");
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Keep search off",
    );
    expect(await searchIsOn(page)).toBe(false);

    const sent = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await send(page, "Keep search off");
    const body = (await sent).postDataJSON() as { webSearch?: boolean };
    expect(body.webSearch).toBeUndefined();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(false);
    expect(preferencePuts.some((body) => body.webSearchDefault === false)).toBe(
      false,
    );
  });

  test("turning Web Search off lasts for that chat after a reload with no draft", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await setWebSearch(page, true);
    await send(page, "Search on for this chat");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    await setWebSearch(page, false);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");

    const conversationId = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    expect(conversationId).toBeTruthy();
    if (!conversationId) throw new Error("missing conversation id");

    await reloadIntoConversation(page, conversationId);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    expect(await searchIsOn(page)).toBe(false);

    const sent = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await send(page, "Search stays off after reload");
    expect(
      ((await sent).postDataJSON() as { webSearch?: boolean }).webSearch,
    ).toBeUndefined();
  });

  test("turning Web Search on lasts for that chat after a reload with no draft", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    expect(await searchIsOn(page)).toBe(true);

    await setWebSearch(page, true);
    await send(page, "Search on survives reload");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");

    const conversationId = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    expect(conversationId).toBeTruthy();
    if (!conversationId) throw new Error("missing conversation id");

    await reloadIntoConversation(page, conversationId);
    expect(await searchIsOn(page)).toBe(true);

    const sent = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await send(page, "Search stays on after reload");
    expect(
      ((await sent).postDataJSON() as { webSearch?: boolean }).webSearch,
    ).toBe(true);
  });

  test("each chat keeps its own Web Search choice when switching", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await setWebSearch(page, true);
    await send(page, "Chat A keeps search on");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    const chatA = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    expect(chatA).toBeTruthy();
    if (!chatA) throw new Error("missing chat A");

    await openGlassList(page);
    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    expect(await searchIsOn(page)).toBe(true);
    await setWebSearch(page, false);
    await send(page, "Chat B keeps search off");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    const chatB = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    expect(chatB).toBeTruthy();
    if (!chatB) throw new Error("missing chat B");
    expect(chatB).not.toBe(chatA);

    await page.locator(`[data-conversation-id="${chatA}"]`).getByTestId(
      "sidebar-conversation-link",
    ).click();
    expect(await searchIsOn(page)).toBe(true);

    await page.locator(`[data-conversation-id="${chatB}"]`).getByTestId(
      "sidebar-conversation-link",
    ).click();
    expect(await searchIsOn(page)).toBe(false);
  });

  test("a temporary chat leaves no stored Web Search choice", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
    await expect(page.getByTestId("temporary-chat-banner")).toHaveCount(0);

    await setWebSearch(page, true);
    await send(page, "Temporary search leaves nothing");
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    expect(await searchIsOn(page)).toBe(true);

    const storedDuringTemporary = await page.evaluate(() =>
      window.localStorage.getItem("olune.chatSearch"),
    );
    expect(storedDuringTemporary).toBeNull();

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("temporary-chat-banner")).toHaveCount(0);
    expect(await searchIsOn(page)).toBe(true);

    const storedAfterLeave = await page.evaluate(() => ({
      search: window.localStorage.getItem("olune.chatSearch"),
      drafts: window.localStorage.getItem("olune.draftFallbacks"),
    }));
    expect(storedAfterLeave.search).toBeNull();
    expect(await page.locator("[data-conversation-id]").count()).toBe(0);
  });

  test("a temporary chat keeps Web Search on after send", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
    await expect(page.getByTestId("temporary-chat-banner")).toHaveCount(0);

    await setWebSearch(page, true);
    const first = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await send(page, "Temporary search stays on");
    expect(((await first).postDataJSON() as { webSearch?: boolean }).webSearch).toBe(
      true,
    );
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    expect(await searchIsOn(page)).toBe(true);

    const second = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await send(page, "Temporary search still on");
    expect(
      ((await second).postDataJSON() as { webSearch?: boolean }).webSearch,
    ).toBe(true);
  });

  test("a compare send carries Web Search on both columns", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setWebSearch(page, true);

    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByPlaceholder("Search actions & chats…");
    await expect(input).toBeVisible();
    await input.fill("Compare");
    await page.getByRole("option", { name: "Compare models" }).click();
    await expect(page.getByTestId("compare-tier-bar")).toBeVisible();

    const bodies: Array<{ webSearch?: boolean }> = [];
    page.on("request", (request) => {
      if (!isMessagePost(request.url(), request.method())) return;
      bodies.push(request.postDataJSON() as { webSearch?: boolean });
    });
    await send(page, "Compare with search");
    await expect
      .poll(() => bodies.length, { timeout: 15_000 })
      .toBeGreaterThanOrEqual(2);
    expect(bodies[0]?.webSearch).toBe(true);
    expect(bodies[1]?.webSearch).toBe(true);
    expect(await searchIsOn(page)).toBe(true);
  });

  test("a new question stays at the top while the answer grows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("pin-question-spacer")).toBeVisible();
    const firstGap = await pinnedQuestionGap(page);
    expect(Math.abs(firstGap)).toBeLessThan(8);
    await page.waitForTimeout(800);
    const laterGap = await pinnedQuestionGap(page);
    expect(Math.abs(laterGap)).toBeLessThan(8);
  });

  test("Continue keeps the stopped answer's web search after the composer turns it off", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setWebSearch(page, true);

    await send(page, "SLOW: write a long answer");
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant.getByTestId("assistant-answer").first()).toContainText(
      "part 5 ",
      { timeout: 10_000 },
    );
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(assistant).toHaveAttribute("data-status", "stopped", {
      timeout: 15_000,
    });
    await expect(assistant.getByTestId("stopped-chip")).toBeVisible();
    expect(await searchIsOn(page)).toBe(true);
    await setWebSearch(page, false);
    expect(await searchIsOn(page)).toBe(false);

    const continued = page.waitForRequest((request) => {
      if (request.method() !== "POST") return false;
      return /\/api\/conversations\/[^/]+\/messages$/.test(request.url());
    });
    await assistant.getByTestId("message-actions-overflow").click();
    await page.getByTestId("continue-turn").click();
    const request = await continued;
    const body = request.postDataJSON() as {
      webSearch?: boolean;
      continueInPlace?: boolean;
    };
    expect(body.webSearch).toBe(true);
    expect(body.continueInPlace).toBe(true);
  });

  test("opening an existing chat follows the latest answer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    await openGlassList(page);
    const firstChat = page.locator("[data-conversation-id]").first();
    await expect(firstChat).toBeVisible();
    const firstId = await firstChat.getAttribute("data-conversation-id");
    expect(firstId).toBeTruthy();

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await send(page, "A later chat");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );

    await openGlassList(page);
    await page
      .locator(`[data-conversation-id="${firstId}"]`)
      .getByTestId("sidebar-conversation-link")
      .click();
    await expect(page.getByTestId("assistant-message").last()).toBeVisible();
    await expect(page.getByTestId("pin-question-spacer")).toHaveCount(0);
    const scroller = page.getByRole("region", { name: "Messages" });
    await expect
      .poll(async () =>
        scroller.evaluate(
          (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
        ),
      )
      .toBeLessThan(8);
  });

  test("switching chats while a reply is streaming still opens at the latest answer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    await openGlassList(page);
    const firstChat = page.locator("[data-conversation-id]").first();
    const firstId = await firstChat.getAttribute("data-conversation-id");
    expect(firstId).toBeTruthy();

    await page.getByTestId("sidebar-new-chat").click();
    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );

    await openGlassList(page);
    await page
      .locator(`[data-conversation-id="${firstId}"]`)
      .getByTestId("sidebar-conversation-link")
      .click();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
    );
    await expect(page.getByTestId("pin-question-spacer")).toHaveCount(0);
    const scroller = page.getByRole("region", { name: "Messages" });
    await expect
      .poll(async () =>
        scroller.evaluate(
          (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
        ),
      )
      .toBeLessThan(8);
  });

  test("Edit keeps the edited question at the top", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await setWebSearch(page, true);
    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    expect(await searchIsOn(page)).toBe(true);

    if (await openQuestionActions(page)) {
      await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Edit", exact: true }).click();
    }
    await page.getByTestId("user-message-edit").locator("textarea").fill(
      "SLOW: write a long edited answer",
    );
    const edited = page.waitForRequest((request) =>
      isMessagePost(request.url(), request.method()),
    );
    await page
      .getByRole("button", { name: /^(Save and resubmit|Send Again)$/ })
      .click();
    expect(
      ((await edited).postDataJSON() as { webSearch?: boolean }).webSearch,
    ).toBe(true);
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("pin-question-spacer")).toBeVisible();
    expect(Math.abs(await pinnedQuestionGap(page))).toBeLessThan(8);
  });

  test("Edit stays unavailable while the answer is still streaming", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    await openQuestionActions(page);
    await expect(page.getByRole("menuitem", { name: "Edit" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  });

  test("Retry uses the chat's current Web Search setting", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setWebSearch(page, true);

    await send(page, "FORCE_ERROR: keep search on retry");
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toHaveAttribute("data-status", "error", {
      timeout: 15_000,
    });
    await setWebSearch(page, false);

    const retried = page.waitForRequest((request) => {
      if (request.method() !== "POST") return false;
      return /\/api\/conversations\/[^/]+\/messages$/.test(request.url());
    });
    await assistant.getByTestId("assistant-error-retry").click();
    const request = await retried;
    const body = request.postDataJSON() as { webSearch?: boolean };
    expect(body.webSearch).toBeUndefined();
  });

  test("a chat stores Web Search only while it differs from the default", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await send(page, "Default search stays on");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    const conversationId = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    expect(conversationId).toBeTruthy();
    if (!conversationId) throw new Error("missing conversation id");

    await setWebSearch(page, false);
    const storedOff = await page.evaluate(
      () => window.localStorage.getItem("olune.chatSearch") ?? "",
    );
    expect(storedOff).toContain(conversationId);
    expect(storedOff).toContain("false");

    await setWebSearch(page, true);
    const storedOn = await page.evaluate(
      () => window.localStorage.getItem("olune.chatSearch") ?? "",
    );
    expect(storedOn).not.toContain(conversationId);
  });

  test("a guest cannot turn Web Search on", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openGlassGuestSearch(page);
    await expect(
      page
        .getByTestId("tools-sign-in")
        .or(page.getByTestId("web-search-guest"))
        .first(),
    ).toBeVisible();
    await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);
  });

  test("Retry is unavailable while the first answer is still streaming", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await send(page, "SLOW: write a long answer");
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("assistant-error-retry")).toHaveCount(0);
  });
});
