import { expect, test, type Page, type Route } from "./coverage-fixture";

import { BE_URL, signInAsNewAccount, waitForBootstrap } from "./helpers";

const SAVED = "saved account draft";
const TYPED = "typed first";
const COMBINED = `${SAVED}\n${TYPED}`;
const REPEATS = Number(process.env.DRAFT_SEND_REPEATS ?? 20);
const GESTURES = ["click", "touch", "enter", "shortcut"] as const;

type Gesture = (typeof GESTURES)[number];

async function holdBootstrap(page: Page): Promise<() => void> {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/bootstrap", async (route: Route) => {
    await held;
    await route.continue();
  });
  return () => release?.();
}

function captureMessagePosts(page: Page): string[] {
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
  return posts;
}

async function saveAccountDraft(page: Page): Promise<void> {
  await page.goto("/");
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  const field = page.getByTestId("composer-textarea");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await field.fill("");
    await field.fill(SAVED);
    try {
      await waitForSavedDraft(page);
      return;
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
}

async function waitForSavedDraft(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
      { timeout: 15_000 },
    )
    .toBe(SAVED);
}

async function disableSendOnEnter(page: Page): Promise<void> {
  const current = await page.request.get(`${BE_URL}/api/bootstrap`);
  expect(current.ok(), await current.text()).toBe(true);
  const prefs = (
    (await current.json()) as { preferences: Record<string, unknown> }
  ).preferences;
  const updated = await page.request.put(`${BE_URL}/api/preferences`, {
    data: {
      defaultTierId: prefs.defaultTierId,
      temporaryByDefault: prefs.temporaryByDefault,
      trainingOptIn: prefs.trainingOptIn,
      sendOnEnter: false,
      autoExpandReasoning: prefs.autoExpandReasoning,
      telemetryEnabled: prefs.telemetryEnabled,
      customInstructions: prefs.customInstructions,
      retentionDays: prefs.retentionDays,
      monthlyBudgetUsd: prefs.monthlyBudgetUsd,
      perConversationBudgetUsd: prefs.perConversationBudgetUsd,
      memoryEnabled: prefs.memoryEnabled,
      keyboardShortcuts: prefs.keyboardShortcuts,
      defaultReasoningEffortId: prefs.defaultReasoningEffortId,
      defaultProviderId: prefs.defaultProviderId,
      webSearchDefault: prefs.webSearchDefault,
      webSearchChoice: prefs.webSearchChoice,
      jsonModeDefault: prefs.jsonModeDefault,
      deepResearchDefault: prefs.deepResearchDefault,
    },
  });
  expect(updated.status(), await updated.text()).toBe(204);
}

async function startGesture(page: Page, gesture: Gesture): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  const send = page.getByTestId("composer-send");
  if (gesture === "click") {
    const box = await send.boundingBox();
    if (!box) throw new Error("send button has no box");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    return;
  }
  if (gesture === "touch") {
    await send.dispatchEvent("pointerdown", {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
      bubbles: true,
    });
    return;
  }
  await field.focus();
  if (gesture === "enter") {
    await page.keyboard.down("Enter");
    return;
  }
  await page.keyboard.down("Control");
  await page.keyboard.down("Enter");
}

async function finishGesture(page: Page, gesture: Gesture): Promise<void> {
  const send = page.getByTestId("composer-send");
  if (gesture === "click") {
    const box = await send.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    }
    await page.mouse.up();
    return;
  }
  if (gesture === "touch") {
    await send.dispatchEvent("pointerup", {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
      bubbles: true,
    });
    await send.dispatchEvent("click", { bubbles: true });
    return;
  }
  await page.keyboard.up("Enter");
  if (gesture === "shortcut") {
    await page.keyboard.up("Control");
  }
}

async function typeEarly(page: Page, fast = false): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  await expect(field).toBeVisible();
  if (fast) {
    await page.waitForSelector("#composer-input");
    await page.focus("#composer-input");
    await page.keyboard.type(TYPED);
    return;
  }
  await field.click();
  await field.pressSequentially(TYPED, { delay: 5 });
}

async function restoreDraftForNextTurn(page: Page): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  await expect(page.getByTestId("user-message-text").last()).toHaveText(TYPED);
  await expect(field).toHaveValue(SAVED);
  await page.getByTestId("sidebar-new-chat").click();
  await expect(field).toHaveValue("");
  await field.fill(SAVED);
  await waitForSavedDraft(page);
}

async function prepareGesture(page: Page, gesture: Gesture): Promise<void> {
  if (gesture !== "shortcut") return;
  await disableSendOnEnter(page);
  await page.reload();
  await waitForBootstrap(page);
}

async function runHeldRepeat(
  page: Page,
  posts: string[],
  gesture: Gesture,
): Promise<void> {
  const before = posts.length;
  await prepareGesture(page, gesture);
  const release = await holdBootstrap(page);
  await page.reload({ waitUntil: "commit" });
  await typeEarly(page);
  await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
  await expect
    .poll(async () =>
      page
        .getByTestId("composer-send")
        .evaluate((button) => (button as HTMLButtonElement).disabled),
    )
    .toBe(false);
  await startGesture(page, gesture);
  release();
  await waitForBootstrap(page);
  await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
  await page.waitForTimeout(400);
  await finishGesture(page, gesture);
  await expect.poll(() => posts.length).toBe(before + 1);
  expect(posts[before]).toBe(TYPED);
  await restoreDraftForNextTurn(page);
  await page.unroute("**/api/bootstrap");
}

async function runNaturalRepeat(
  page: Page,
  posts: string[],
  gesture: Gesture,
): Promise<void> {
  const before = posts.length;
  await prepareGesture(page, gesture);
  // Hold bootstrap until the press starts. A fixed delay can expire under
  // coverage before that press, and the draft then joins too early.
  const release = await holdBootstrap(page);
  await page.reload({ waitUntil: "commit" });
  await typeEarly(page, true);
  await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
  await expect
    .poll(async () =>
      page
        .getByTestId("composer-send")
        .evaluate((button) => (button as HTMLButtonElement).disabled),
    )
    .toBe(false);
  await startGesture(page, gesture);
  release();
  await waitForBootstrap(page);
  await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
  await finishGesture(page, gesture);
  await expect.poll(() => posts.length).toBe(before + 1);
  expect(posts[before]).toBe(TYPED);
  await restoreDraftForNextTurn(page);
  await page.unroute("**/api/bootstrap");
}

test.describe("composer send uses the text visible at gesture start", () => {
  test.describe.configure({ timeout: 600_000 });

  test("held timing keeps the start text for click, touch, Enter and the shortcut", async ({
    page,
  }) => {
    const posts = captureMessagePosts(page);
    await saveAccountDraft(page);

    for (let i = 0; i < REPEATS; i += 1) {
      await runHeldRepeat(page, posts, GESTURES[i % GESTURES.length]);
    }
  });

  test("natural timing keeps the start text for click, touch, Enter and the shortcut", async ({
    page,
  }) => {
    const posts = captureMessagePosts(page);
    await saveAccountDraft(page);

    for (let i = 0; i < REPEATS; i += 1) {
      await runNaturalRepeat(page, posts, GESTURES[i % GESTURES.length]);
    }
  });

  test("glass: a mouse press held until the app is ready sends the typed text", async ({
    page,
  }) => {
    const posts = captureMessagePosts(page);
    await saveAccountDraft(page);
    await page.evaluate(() => localStorage.setItem("olune.glass", "1"));
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await typeEarly(page);
    await expect(
      page.locator('[data-glass-mount="composer-glass"]'),
    ).toHaveCount(1);
    const send = page.getByTestId("composer-send");
    await expect(send).toHaveJSProperty("disabled", false);
    // Wait for the row to come to rest before taking the button's place.
    let last = "";
    await expect
      .poll(async () => {
        const now = JSON.stringify(await send.boundingBox());
        const same = now === last;
        last = now;
        return same;
      })
      .toBe(true);
    await startGesture(page, "click");
    release();
    await waitForBootstrap(page);
    await finishGesture(page, "click");
    await expect.poll(() => posts).toEqual([TYPED]);
  });

  // Keys only: offline, the press has to start on a Send that is greyed.
  for (const gesture of ["enter", "shortcut"] as const) {
    test(`glass: going offline during a held ${gesture} sends nothing`, async ({
      page,
      context,
    }) => {
      const posts = captureMessagePosts(page);
      await saveAccountDraft(page);
      await page.evaluate(() => localStorage.setItem("olune.glass", "1"));
      await prepareGesture(page, gesture);
      const release = await holdBootstrap(page);
      await page.reload({ waitUntil: "commit" });
      // Type once the glass composer is in: text typed before it can be lost
      // on load, which is not what this test is about.
      await expect(
        page.locator('[data-glass-mount="composer-glass"]'),
      ).toHaveCount(1);
      await typeEarly(page);
      const field = page.getByTestId("composer-textarea");
      // aria-disabled stays true until the join, so read the property.
      await expect(page.getByTestId("composer-send")).toHaveJSProperty(
        "disabled",
        false,
      );
      await startGesture(page, gesture);
      release();
      await waitForBootstrap(page);
      await expect(field).toHaveValue(TYPED);
      await context.setOffline(true);
      await finishGesture(page, gesture);
      // The saved draft joins, as after any press that sends nothing.
      await expect(field).toHaveValue(COMBINED);
      await page.waitForTimeout(1_000);
      expect(posts).toEqual([]);
      await expect(field).toHaveValue(COMBINED);
      await context.setOffline(false);
      await field.press("ControlOrMeta+Enter");
      await expect.poll(() => posts).toEqual([COMBINED]);
    });
  }

  test("Send stays unavailable until the combined draft is on screen", async ({
    page,
  }) => {
    await saveAccountDraft(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await typeEarly(page);
    await page.evaluate(() => {
      const samples: Array<{ value: string; enabled: boolean }> = [];
      const sample = () => {
        const field = document.getElementById("composer-input");
        const send = document.querySelector('[data-testid="composer-send"]');
        if (
          field instanceof HTMLTextAreaElement &&
          send instanceof HTMLButtonElement
        ) {
          samples.push({
            value: field.value,
            enabled:
              !send.disabled && send.getAttribute("aria-disabled") !== "true",
          });
        }
        (
          window as Window & {
            __sendGate?: Array<{ value: string; enabled: boolean }>;
            __sendGateRaf?: number;
          }
        ).__sendGate = samples;
        (
          window as Window & {
            __sendGateRaf?: number;
          }
        ).__sendGateRaf = requestAnimationFrame(sample);
      };
      sample();
    });
    release();
    const send = page.getByTestId("composer-send");
    const field = page.getByTestId("composer-textarea");
    await expect(field).toHaveValue(COMBINED, { timeout: 15_000 });
    await expect(send).toBeEnabled();
    const samples = await page.evaluate(() => {
      const host = window as Window & {
        __sendGate?: Array<{ value: string; enabled: boolean }>;
        __sendGateRaf?: number;
      };
      if (host.__sendGateRaf) cancelAnimationFrame(host.__sendGateRaf);
      const field = document.getElementById("composer-input");
      const send = document.querySelector('[data-testid="composer-send"]');
      const samples = host.__sendGate ?? [];
      if (
        field instanceof HTMLTextAreaElement &&
        send instanceof HTMLButtonElement
      ) {
        samples.push({
          value: field.value,
          enabled:
            !send.disabled && send.getAttribute("aria-disabled") !== "true",
        });
      }
      return samples;
    });
    expect(
      samples.some((sample) => sample.enabled && sample.value === TYPED),
    ).toBe(false);
    expect(
      samples.some((sample) => sample.enabled && sample.value === COMBINED),
    ).toBe(true);
  });

  test("a guest can send as soon as the composer is ready", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("guest send");
    await expect(page.getByTestId("composer-send")).toBeEnabled();
    const posts = captureMessagePosts(page);
    await page.getByTestId("composer-send").click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("guest send");
  });

  test("an account without a saved draft can send as soon as the composer is ready", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("account send");
    await expect(page.getByTestId("composer-send")).toBeEnabled();
    const posts = captureMessagePosts(page);
    await page.getByTestId("composer-send").click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("account send");
  });

  test("releasing the mouse outside Send cancels the send", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("drag off text");
    const send = page.getByTestId("composer-send");
    await expect(send).toBeEnabled();
    const posts = captureMessagePosts(page);
    const box = await send.boundingBox();
    if (!box) throw new Error("send button has no box");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 40);
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect(posts).toEqual([]);
    await expect(field).toHaveValue("drag off text");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
  });

  test("releasing a touch outside Send cancels the send", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("drag off text");
    const send = page.getByTestId("composer-send");
    await expect(send).toBeEnabled();
    const posts = captureMessagePosts(page);
    const box = await send.boundingBox();
    if (!box) throw new Error("send button has no box");
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    const endY = box.y - 40;
    await send.dispatchEvent("pointerdown", {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
      bubbles: true,
      clientX: startX,
      clientY: startY,
    });
    await page.evaluate(
      ({ x, y }) => {
        const target = document.elementFromPoint(x, y) ?? document.body;
        target.dispatchEvent(
          new PointerEvent("pointerup", {
            pointerType: "touch",
            button: 0,
            isPrimary: true,
            bubbles: true,
            clientX: x,
            clientY: y,
          }),
        );
      },
      { x: startX, y: endY },
    );
    await page.waitForTimeout(400);
    expect(posts).toEqual([]);
    await expect(field).toHaveValue("drag off text");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
  });

  test("dragging the mouse back onto Send still sends", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("drag back text");
    const send = page.getByTestId("composer-send");
    await expect(send).toBeEnabled();
    const posts = captureMessagePosts(page);
    const box = await send.boundingBox();
    if (!box) throw new Error("send button has no box");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 40);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.up();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("drag back text");
    await expect(field).toHaveValue("");
  });

  test("dragging a touch back onto Send still sends", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("drag back text");
    const send = page.getByTestId("composer-send");
    await expect(send).toBeEnabled();
    const posts = captureMessagePosts(page);
    const box = await send.boundingBox();
    if (!box) throw new Error("send button has no box");
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    await send.dispatchEvent("pointerdown", {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
      bubbles: true,
      clientX: startX,
      clientY: startY,
    });
    await page.evaluate(
      ({ x, y }) => {
        const target = document.elementFromPoint(x, y) ?? document.body;
        target.dispatchEvent(
          new PointerEvent("pointerup", {
            pointerType: "touch",
            button: 0,
            isPrimary: true,
            bubbles: true,
            clientX: x,
            clientY: y,
          }),
        );
      },
      { x: startX, y: box.y - 40 },
    );
    await send.dispatchEvent("pointerdown", {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
      bubbles: true,
      clientX: startX,
      clientY: startY,
    });
    await send.dispatchEvent("pointerup", {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
      bubbles: true,
      clientX: startX,
      clientY: startY,
    });
    await send.dispatchEvent("click", {
      bubbles: true,
      clientX: startX,
      clientY: startY,
    });
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("drag back text");
    await expect(field).toHaveValue("");
  });

  test("Space sends from the Send button", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("space send");
    const send = page.getByTestId("composer-send");
    await expect(send).toBeEnabled();
    const posts = captureMessagePosts(page);
    await send.focus();
    await page.keyboard.press("Space");
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("space send");
    await expect(field).toHaveValue("");
  });

  test("Space sends after a cancelled drag-off", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("space after cancel");
    const send = page.getByTestId("composer-send");
    await expect(send).toBeEnabled();
    const posts = captureMessagePosts(page);
    const box = await send.boundingBox();
    if (!box) throw new Error("send button has no box");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 40);
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect(posts).toEqual([]);
    await send.focus();
    await page.keyboard.press("Space");
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe("space after cancel");
    await expect(field).toHaveValue("");
  });

  test("window blur during a held Send still sends only the typed text", async ({
    page,
  }) => {
    const posts = captureMessagePosts(page);
    await saveAccountDraft(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await typeEarly(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await expect
      .poll(async () =>
        page
          .getByTestId("composer-send")
          .evaluate((button) => (button as HTMLButtonElement).disabled),
      )
      .toBe(false);
    await startGesture(page, "click");
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await page.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
    });
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await finishGesture(page, "click");
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe(TYPED);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(SAVED);
    await page.unroute("**/api/bootstrap");
  });

  test("a lost release outside the window joins the draft and sends nothing", async ({
    page,
  }) => {
    const posts = captureMessagePosts(page);
    await saveAccountDraft(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await typeEarly(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await expect
      .poll(async () =>
        page
          .getByTestId("composer-send")
          .evaluate((button) => (button as HTMLButtonElement).disabled),
      )
      .toBe(false);
    await startGesture(page, "click");
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await page.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
    });
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await page.evaluate(() => {
      document.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          buttons: 0,
        }),
      );
    });
    await expect(page.getByTestId("composer-textarea")).toHaveValue(COMBINED, {
      timeout: 15_000,
    });
    expect(posts).toEqual([]);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    expect(posts).toEqual([]);
    await page.unroute("**/api/bootstrap");
  });

  test("a right click on Send still joins the saved draft", async ({
    page,
  }) => {
    await saveAccountDraft(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await typeEarly(page);
    const field = page.getByTestId("composer-textarea");
    const send = page.getByTestId("composer-send");
    await expect(field).toHaveValue(TYPED);
    await expect
      .poll(async () =>
        send.evaluate((button) => (button as HTMLButtonElement).disabled),
      )
      .toBe(false);
    // Send stays aria-disabled until the draft joins, so Playwright's
    // actionability check would refuse a normal click.
    await send.click({ button: "right", force: true });
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue(COMBINED, { timeout: 15_000 });
    await expect(send).toBeEnabled();
    await page.unroute("**/api/bootstrap");
  });

  test("Ctrl-click on Send still sends only the typed text", async ({
    page,
  }) => {
    const posts = captureMessagePosts(page);
    await saveAccountDraft(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await typeEarly(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await expect
      .poll(async () =>
        page
          .getByTestId("composer-send")
          .evaluate((button) => (button as HTMLButtonElement).disabled),
      )
      .toBe(false);
    await page.keyboard.down("Control");
    await startGesture(page, "click");
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await finishGesture(page, "click");
    await page.keyboard.up("Control");
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe(TYPED);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(SAVED);
    await page.unroute("**/api/bootstrap");
  });

  test("contextmenu during a held Send still sends only the typed text", async ({
    page,
  }) => {
    const posts = captureMessagePosts(page);
    await saveAccountDraft(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await typeEarly(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await expect
      .poll(async () =>
        page
          .getByTestId("composer-send")
          .evaluate((button) => (button as HTMLButtonElement).disabled),
      )
      .toBe(false);
    await startGesture(page, "click");
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await page.getByTestId("composer-send").dispatchEvent("contextmenu", {
      bubbles: true,
    });
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await finishGesture(page, "click");
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toBe(TYPED);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(SAVED);
    await page.unroute("**/api/bootstrap");
  });

  test("a swallowed menu release joins the draft on the next pointer event", async ({
    page,
  }) => {
    const posts = captureMessagePosts(page);
    await saveAccountDraft(page);
    const release = await holdBootstrap(page);
    await page.reload({ waitUntil: "commit" });
    await typeEarly(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await expect
      .poll(async () =>
        page
          .getByTestId("composer-send")
          .evaluate((button) => (button as HTMLButtonElement).disabled),
      )
      .toBe(false);
    await page.keyboard.down("Control");
    await startGesture(page, "click");
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await page.getByTestId("composer-send").dispatchEvent("contextmenu", {
      bubbles: true,
    });
    await expect(page.getByTestId("composer-textarea")).toHaveValue(TYPED);
    await page.evaluate(() => {
      document.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          buttons: 0,
        }),
      );
    });
    await expect(page.getByTestId("composer-textarea")).toHaveValue(COMBINED, {
      timeout: 15_000,
    });
    expect(posts).toEqual([]);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await page.keyboard.up("Control");
    expect(posts).toEqual([]);
    await page.unroute("**/api/bootstrap");
  });
});
