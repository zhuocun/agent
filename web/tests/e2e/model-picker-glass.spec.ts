import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "./coverage-fixture";

import {
  gotoWithGlass,
  hideNextDevOverlay,
  waitForGlassAreas,
} from "./glass-helpers";
import {
  BE_URL,
  createAccount,
  modelModeTrigger,
  openFromSidebar,
  waitForBootstrap,
} from "./helpers";

type StubChat = {
  selectedModelId: string;
  heldEffort: string | null;
  messages: Array<{ parts: Array<Record<string, unknown>> }>;
};

const FLASH = "deepseek-flash";
const V4_PRO = "deepseek-v4-pro";

async function start(page: Page): Promise<void> {
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await expect(page.locator('[data-glass-mount="composer-glass"]')).toBeAttached();
  await expect(
    page.locator('[data-glass-mount="model-mode-picker-glass"]'),
  ).toBeAttached();
}

function trigger(page: Page) {
  return modelModeTrigger(page);
}

async function expectChoice(page: Page, model: string, effort: string) {
  await expect(trigger(page)).toHaveAttribute(
    "aria-label",
    `${model} · ${effort}. Model and effort. Change.`,
  );
  await expect(trigger(page).getByTestId("effort-tag")).toHaveText(effort);
}

// Send `text` and return the body of the message request it made.
async function send(page: Page, text: string) {
  const request = page.waitForRequest(
    (item) =>
      item.method() === "POST" && /\/conversations\/[^/]+\/messages$/.test(item.url()),
  );
  await page.getByTestId("composer-textarea").fill(text);
  await page.getByTestId("composer-send").click();
  return (await request).postDataJSON() as Record<string, unknown>;
}

async function answered(page: Page) {
  const answer = page.getByTestId("assistant-message").last();
  await expect(answer).toHaveAttribute("data-status", "done");
  return answer;
}

async function choose(page: Page, testIds: string[]) {
  await trigger(page).click();
  for (const id of testIds) await page.getByTestId(id).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(testIds[0]!)).toHaveCount(0);
}

async function newChat(page: Page) {
  await page.getByRole("button", { name: "New chat", exact: true }).first().click();
  await expect(page.getByTestId("assistant-message")).toHaveCount(0);
}

async function savedEffort(page: Page): Promise<unknown> {
  const response = await page.request.get(`${BE_URL}/api/bootstrap`);
  return (await response.json()).modelDefaults.defaultEffort;
}

// A chat stored the way an older client stored it, with one answer.
async function tierChat(page: Page, tier: string): Promise<string> {
  const created = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedTierId: tier },
  });
  expect(created.ok()).toBe(true);
  const id = (await created.json()).id as string;
  const sent = await page.request.post(
    `${BE_URL}/api/conversations/${id}/messages`,
    {
      data: {
        clientMessageId: crypto.randomUUID(),
        tierId: tier,
        text: `from ${tier}`,
      },
    },
  );
  expect(sent.ok()).toBe(true);
  return id;
}

test.describe("model and effort picker", () => {
  test("a guest chooses among Flash's efforts and is asked to sign in for V4 Pro", async ({
    page,
  }) => {
    await start(page);
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");

    await trigger(page).click();
    await expect(page.getByTestId(`model-option-${V4_PRO}`)).toHaveCount(0);
    await expect(page.getByTestId("model-sign-in")).toContainText(
      "Sign in to use V4 Pro. Any account works.",
    );
    await expect(page.getByTestId("picker-other-models")).toHaveCount(0);
    for (const effort of ["off", "low", "high", "max"]) {
      await expect(page.getByTestId(`effort-option-${effort}`)).toBeVisible();
    }
    await page.getByTestId("effort-option-max").click();
    // Choosing applies at once and leaves the picker open.
    await expect(page.getByTestId("effort-option-max")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expectChoice(page, "DeepSeek V4.1 Flash", "Max");
    await page.getByTestId("model-sign-in").click();
    await expect(page.getByTestId("guest-sign-in-copy")).toHaveText(
      "Sign in to use V4 Pro. Any account works.",
    );
    await page.keyboard.press("Escape");

    await expect.poll(() => savedEffort(page)).toBe("max");
    await page.reload();
    await waitForBootstrap(page);
    await expectChoice(page, "DeepSeek V4.1 Flash", "Max");

    const body = await send(page, "hello");
    expect(body).toMatchObject({ modelId: FLASH, effort: "max" });
    expect(body).not.toHaveProperty("tierId");
    expect(body).not.toHaveProperty("reasoningEffort");
    expect(body).not.toHaveProperty("providerId");
    const answer = await answered(page);
    await expect(answer.getByTestId("message-attribution")).toContainText(
      "DeepSeek V4.1 Flash",
    );
    await expect(answer.getByTestId("effort-tag")).toHaveText("Max");
  });

  test("a model belongs to its chat and never changes the default", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);
    await choose(page, [`model-option-${V4_PRO}`]);
    await expectChoice(page, "DeepSeek V4 Pro", "High");
    const created = page.waitForRequest(
      (item) => item.method() === "POST" && item.url().endsWith("/api/conversations"),
    );
    const body = await send(page, "a chat on V4 Pro");
    expect((await created).postDataJSON()).toMatchObject({
      selectedModelId: V4_PRO,
    });
    expect(body).toMatchObject({ modelId: V4_PRO, effort: "high" });
    const answer = await answered(page);
    await expect(answer.getByTestId("message-attribution")).toContainText(
      "DeepSeek V4 Pro",
    );
    const chatId = page.url();

    await newChat(page);
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
    await page.reload();
    await waitForBootstrap(page);
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
    const list = await page.request.get(`${BE_URL}/api/bootstrap`);
    const boot = await list.json();
    expect(boot.modelDefaults.defaultModelId).toBe(FLASH);
    await openFromSidebar(page, boot.conversations[0].id);
    await expectChoice(page, "DeepSeek V4 Pro", "High");

    // Changing the model of a stored chat is saved on the chat.
    await choose(page, [`model-option-${FLASH}`]);
    await expect
      .poll(async () => {
        const chat = await page.request.get(
          `${BE_URL}/api/conversations/${boot.conversations[0].id}`,
        );
        return (await chat.json()).selectedModelId;
      })
      .toBe(FLASH);
    expect(chatId).toBeTruthy();
  });

  test("a chat or default that still holds a tier reads as a model and effort", async ({
    page,
  }) => {
    await createAccount(page);
    const pro = await tierChat(page, "auto");
    await page.route(`**/api/conversations/${pro}`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: {
          ...(await response.json()),
          selectedTierId: "pro",
          selectedModelId: FLASH,
          heldEffort: "max",
        },
      });
    });
    const fast = await tierChat(page, "fast");
    const smart = await tierChat(page, "smart");
    await start(page);

    await openFromSidebar(page, pro);
    await expectChoice(page, "DeepSeek V4.1 Flash", "Max");
    await trigger(page).click();
    await expect(
      page.getByText(
        "Thinks longest, costs most. This chat keeps Max from before. A choice here applies to all your chats.",
      ),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await openFromSidebar(page, fast);
    await expectChoice(page, "DeepSeek V4.1 Flash", "Instant");
    await openFromSidebar(page, smart);
    await expectChoice(page, "DeepSeek V4 Pro", "High");

    // Once the person chooses an effort it is used in old chats too.
    await choose(page, ["effort-option-low"]);
    await openFromSidebar(page, pro);
    await expectChoice(page, "DeepSeek V4.1 Flash", "Low");
    await openFromSidebar(page, fast);
    await expectChoice(page, "DeepSeek V4.1 Flash", "Low");
  });

  test("a guest's Smart chat says why it uses Flash, then stays there", async ({
    page,
  }) => {
    // A guest can still hold a Smart chat from before V4 Pro needed an account.
    const smart = await tierChat(page, "smart");
    await start(page);
    await openFromSidebar(page, smart);
    await expect(page.getByTestId("model-note")).toContainText(
      "V4 Pro needs an account, so this chat uses V4.1 Flash.",
    );
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
    const body = await send(page, "carry on");
    expect(body).toMatchObject({ modelId: FLASH });
    await answered(page);
    await expect(page.getByTestId("model-note")).toHaveCount(0);
  });

  test("a default saved in Settings as a tier applies to the next new chat", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);

    // With no chosen effort, a tier saved by an older client brings its own.
    await storeDefault(page, { defaultTierId: "fast" });
    await page.reload();
    await waitForBootstrap(page);
    await expectChoice(page, "DeepSeek V4.1 Flash", "Instant");
    await storeDefault(page, { defaultTierId: "smart" });
    await page.reload();
    await waitForBootstrap(page);
    await expectChoice(page, "DeepSeek V4 Pro", "High");

    const setDefault = async (name: RegExp) => {
      await openSettingsAt(page, /^Chat Defaults/);
      const saved = page.waitForResponse(
        (item) =>
          item.request().method() === "PUT" && item.url().endsWith("/api/preferences"),
      );
      await pickFrom(page, "default-model", name);
      await saved;
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("default-model")).toHaveCount(0);
    };

    // A model picked in the composer is this chat's alone, and a chosen effort
    // survives a later save in Settings.
    await choose(page, [`model-option-${FLASH}`, "effort-option-max"]);
    await expect.poll(() => savedEffort(page)).toBe("max");
    await page.reload();
    await waitForBootstrap(page);
    await expectChoice(page, "DeepSeek V4 Pro", "Max");
    await setDefault(/^V4\.1 Flash/);
    await expectChoice(page, "DeepSeek V4.1 Flash", "Max");
    expect(await savedEffort(page)).toBe("max");
    await setDefault(/^V4 Pro/);
    await expectChoice(page, "DeepSeek V4 Pro", "Max");
    expect(await savedEffort(page)).toBe("max");
  });

  test("a switched answer says another model wrote it", async ({ page }) => {
    await createAccount(page);
    await start(page);
    await choose(page, [`model-option-${V4_PRO}`]);
    await send(page, "FORCE_V4_PRO_DOWN: prove it");
    const answer = await answered(page);
    const note = answer.getByTestId("attribution-substitution");
    await expect(note).toHaveText(
      "DeepSeek V4.1 Flash answered instead of DeepSeek V4 Pro, which wasn't available.",
    );
    // After the text and before its sources.
    expect(
      await note.evaluate((node) => {
        const message = node.closest('[data-testid="assistant-message"]')!;
        const follows = (a: Element, b: Element) =>
          !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        return [
          follows(message.querySelector('[data-testid="assistant-answer"]')!, node),
          follows(node, message.querySelector('[data-testid="message-attribution"]')!),
        ];
      }),
    ).toEqual([true, true]);
    await expect(
      page.getByRole("status").filter({ hasText: "Response finished." }),
    ).toHaveText(
      "Response finished. DeepSeek V4.1 Flash answered instead of DeepSeek V4 Pro.",
    );
    await expect(answer.getByTestId("message-attribution")).toHaveAttribute(
      "aria-label",
      /^served by DeepSeek V4\.1 Flash, High effort/,
    );
    // The chat keeps its model.
    await expectChoice(page, "DeepSeek V4 Pro", "High");
  });

  for (const keys of [false, true]) {
    test(`a model failure shows an error that can be tried again${keys ? ", or changed with a key" : ""}`, async ({
      page,
    }) => {
      await createAccount(page);
      if (keys) {
        await patchModels(page, (model) => {
          model.available = true;
        });
      }
      await start(page);
      await choose(page, [`model-option-${V4_PRO}`]);
      // Both V4 Pro and the Flash stand-in fail on this marker.
      await send(page, "FORCE_FALLBACK_RETRY: prove it");
      const error = page.getByTestId("assistant-error");
      await expect(error).toBeVisible();
      await expect(error).toContainText("V4 Pro isn't available right now");
      await expect(error).toContainText("V4.1 Flash couldn't answer either.");
      await expect(error).toContainText("Your message is saved.");
      // Without a key there is no third model after these two.
      const change = page.getByTestId("assistant-error-change-model");
      await expect(change).toHaveCount(keys ? 1 : 0);
      if (keys) {
        const option = page.getByTestId(`model-option-${FLASH}`);
        // A key's own click must not close the picker it just opened.
        for (const key of [null, "Enter", "Space"]) {
          if (key) await change.press(key);
          else await change.click();
          await expect(option).toBeVisible();
          await page.waitForTimeout(500);
          await expect(option).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(option).toHaveCount(0);
        }
      }
      const retried = page.waitForRequest("**/api/conversations/*/messages");
      await page.getByTestId("assistant-error-retry").click();
      expect((await retried).postDataJSON()).toMatchObject({ modelId: V4_PRO });
      await expect(error).toBeVisible();
    });
  }

  test("a guest refused V4 Pro can sign in or take one answer from Flash", async ({
    page,
  }) => {
    await start(page);
    let refused = false;
    await page.route("**/api/conversations/*/messages", async (route) => {
      if (refused) return route.continue();
      refused = true;
      await route.fulfill({
        status: 403,
        json: {
          code: "SIGN_IN_REQUIRED",
          severity: "warning",
          title: "Sign in to use V4 Pro",
          body: "Guests can use V4.1 Flash.",
          actions: [{ label: "Sign Up or Sign In", kind: "open_settings" }],
          meta: { modelId: V4_PRO, fallbackModelId: FLASH },
        },
      });
    });
    await send(page, "hello");
    const error = page.getByTestId("assistant-error");
    await expect(error).toContainText("Sign in to use V4 Pro");
    await expect(page.getByTestId("assistant-error-retry")).toHaveCount(0);
    await page.getByTestId("assistant-error-sign-in").click();
    await expect(page.getByTestId("guest-sign-in-copy")).toHaveText(
      "Sign in to use V4 Pro. Any account works.",
    );
    await page.keyboard.press("Escape");
    const retried = page.waitForRequest("**/api/conversations/*/messages");
    await page.getByTestId("assistant-error-answer-with").click();
    expect((await retried).postDataJSON()).toMatchObject({ modelId: FLASH });
    await answered(page);
  });

  test("Regenerate With runs one answer on another model and effort", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);
    await send(page, "hello");
    const answer = await answered(page);
    await answer.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Regenerate With" }).click();
    await expect(
      page.getByTestId(`regenerate-with-${FLASH}-high`),
    ).toHaveAttribute("aria-checked", "true");
    const request = page.waitForRequest("**/api/conversations/*/messages");
    await page.getByTestId(`regenerate-with-${V4_PRO}-max`).click();
    const body = (await request).postDataJSON();
    expect(body).toMatchObject({
      modelId: V4_PRO,
      effort: "max",
      regenerate: true,
    });
    const next = await answered(page);
    await expect(next.getByTestId("message-attribution")).toContainText(
      "DeepSeek V4 Pro",
    );
    await expect(next.getByTestId("effort-tag")).toHaveText("Max");
    // For that answer only.
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
    expect(await savedEffort(page)).toBeNull();
  });

  test("the radios are one Tab stop and arrows move and choose", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);
    await trigger(page).focus();
    await page.keyboard.press("Enter");
    const flash = page.getByTestId(`model-option-${FLASH}`);
    const pro = page.getByTestId(`model-option-${V4_PRO}`);
    await expect(flash).toHaveAttribute("tabindex", "0");
    await expect(pro).toHaveAttribute("tabindex", "-1");
    await flash.focus();
    await page.keyboard.press("ArrowDown");
    await expect(pro).toBeFocused();
    await expect(pro).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("picker-other-models").click();
    await expect(page.getByRole("button", { name: "Add an Anthropic Key" }).or(
      page.getByRole("button", { name: /Add an Anthropic Key/ }),
    ).first()).toBeVisible();
    // Escape goes back a page, then closes.
    await page.keyboard.press("Escape");
    await expect(pro).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pro).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
  });

  for (const width of [320, 390]) {
    test(`the effort stays in sight on a ${width}px phone`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await createAccount(page);
      await start(page);
      await choose(page, [`model-option-${V4_PRO}`, "effort-option-max"]);
      for (const text of ["", "a question being written"]) {
        await page.getByTestId("composer-textarea").fill(text);
        await expect(trigger(page).getByTestId("effort-tag")).toBeInViewport({
          ratio: 1,
        });
        const overflow = await page
          .getByTestId("composer-textarea")
          .evaluate((node) => {
            const card = node.parentElement!.getBoundingClientRect();
            const buttons = node.parentElement!.querySelectorAll("button");
            return [...buttons].filter((button) => {
              const box = button.getBoundingClientRect();
              return box.width > 0 && (box.right > card.right + 0.5 || box.left < card.left - 0.5);
            }).length;
          });
        expect(overflow).toBe(0);
      }
    });
  }
});

// Rewrite one field of the bootstrap's model list.
async function patchModels(
  page: Page,
  edit: (model: Record<string, unknown>) => void,
): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.models.forEach(edit);
    await route.fulfill({ response, json: body });
  });
}

// Open a stored chat as if it held `patch`.
async function stubChat(
  page: Page,
  patch: (chat: StubChat) => void,
): Promise<string> {
  const id = await tierChat(page, "auto");
  await page.route(`**/api/conversations/${id}`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const chat = await response.json();
    patch(chat);
    await route.fulfill({ response, json: chat });
  });
  return id;
}

test.describe("model picker: what a model can't do", () => {
  // A stubbed chat can still be loading when its test ends.
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("files the new model can't read are removed, and Undo brings them back", async ({
    page,
  }) => {
    await createAccount(page);
    await patchModels(page, (model) => {
      if (model.id === V4_PRO) model.supportsAttachments = false;
    });
    await start(page);
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("notes"),
    });
    const chip = page.getByText("notes.txt", { exact: true });
    await expect(chip).toBeVisible();
    await choose(page, [`model-option-${V4_PRO}`]);
    await expect(chip).toHaveCount(0);
    await expect(
      page.getByText("V4 Pro can't read files, so they were removed"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(chip).toBeVisible();
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
  });

  test("an image in the chat is named above the text and is not regenerated", async ({
    page,
  }) => {
    await createAccount(page);
    const id = await stubChat(page, (chat) => {
      chat.messages[0].parts.push({
        type: "attachment",
        id: "a1",
        name: "screen.png",
        mediaType: "image",
        mimeType: "image/png",
        sizeBytes: 10,
        storagePolicy: "transient",
      });
    });
    await start(page);
    await openFromSidebar(page, id);
    const note = page.getByTestId("model-note");
    await expect(note).toContainText(
      "V4.1 Flash can't read the image in this chat. It answers from the text only.",
    );
    let asked = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/messages")) {
        asked += 1;
      }
    });
    const answer = page.getByTestId("assistant-message").last();
    await answer.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Regenerate", exact: true }).click();
    await expect(page.getByText("V4.1 Flash can't read this image")).toBeVisible();
    await expect(answer).toHaveAttribute("data-status", "done");
    expect(asked).toBe(0);
    // Sending accepts the line.
    await send(page, "go on");
    await answered(page);
    await expect(note).toHaveCount(0);
  });

  test("a chat on a model whose key is gone can't send until it changes", async ({
    page,
  }) => {
    await createAccount(page);
    const id = await stubChat(page, (chat) => {
      chat.selectedModelId = "claude-sonnet-4-6";
      chat.heldEffort = null;
    });
    await start(page);
    await openFromSidebar(page, id);
    await expect(trigger(page)).toHaveAttribute(
      "aria-label",
      "Claude Sonnet 4.6. Model. Change.",
    );
    await expect(page.getByTestId("model-note")).toContainText(
      "Sonnet 4.6 needs your Anthropic key.",
    );
    await page.getByTestId("composer-textarea").fill("hello");
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    await page.getByRole("button", { name: "Change model" }).click();
    await expect(
      page.getByText(
        "Claude Sonnet 4.6 has no effort setting. High is kept for your other chats.",
      ),
    ).toBeVisible();
    await page.getByTestId(`model-option-${FLASH}`).click();
    await expect(page.getByTestId("model-note")).toHaveCount(0);
    await expect(page.getByTestId("composer-send")).toBeEnabled();
  });

  test("Deep Research says it runs on V4.1 Flash", async ({ page }) => {
    await createAccount(page);
    await start(page);
    await choose(page, [`model-option-${V4_PRO}`]);
    await page.getByTestId("composer-more-actions").click();
    const research = page.getByTestId("deep-research-toggle");
    await expect(research).toContainText("Runs on V4.1 Flash, not V4 Pro.");
    await research.click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("model-note")).toHaveText(
      "Deep Research runs on V4.1 Flash, not V4 Pro.",
    );
  });

  test("creating an account from the V4 Pro card moves the chat to V4 Pro", async ({
    page,
  }) => {
    await start(page);
    await trigger(page).click();
    await page.getByTestId("model-sign-in").click();
    await page.getByText("Create Account", { exact: true }).first().click();
    await page.getByLabel("Email").fill(`picker-${Date.now()}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("supersecret");
    await page.getByRole("button", { name: "Create Account", exact: true }).last().click();
    await expect(page.getByText("Signed in. This chat uses V4 Pro.")).toBeVisible();
    await expectChoice(page, "DeepSeek V4 Pro", "High");
  });
});

// Hold every PATCH that names a model, and answer each when the test says so.
async function holdModelSaves(page: Page) {
  const held: Array<(status: number) => Promise<void>> = [];
  await page.route("**/api/conversations/*", async (route) => {
    const request = route.request();
    if (
      request.method() !== "PATCH" ||
      !("selectedModelId" in (request.postDataJSON() ?? {}))
    ) {
      return route.continue();
    }
    let release!: (status: number) => void;
    const answer = new Promise<number>((resolve) => {
      release = resolve;
    });
    let finished!: () => void;
    const done = new Promise<void>((resolve) => {
      finished = resolve;
    });
    held.push(async (status) => {
      release(status);
      await done;
    });
    const status = await answer;
    if (status === 200) await route.continue();
    else await route.fulfill({ status, json: { code: "BOOM", title: "no" } });
    finished();
  });
  return held;
}

async function storedModel(page: Page, id: string): Promise<unknown> {
  const chat = await page.request.get(`${BE_URL}/api/conversations/${id}`);
  return (await chat.json()).selectedModelId;
}

test.describe("model picker: saving a chat's model", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("a save that fails after the chat is left changes nothing else", async ({
    page,
  }) => {
    await createAccount(page);
    const first = await tierChat(page, "auto");
    const second = await tierChat(page, "smart");
    await start(page);
    const held = await holdModelSaves(page);
    await openFromSidebar(page, first);
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
    await choose(page, [`model-option-${V4_PRO}`]);
    await openFromSidebar(page, second);
    await expectChoice(page, "DeepSeek V4 Pro", "High");
    await expect.poll(() => held.length).toBe(1);
    await held[0]!(500);
    await expect(page.getByText("Couldn't change the model")).toBeVisible();
    await expectChoice(page, "DeepSeek V4 Pro", "High");
  });

  test("an earlier save that fails late leaves the last choice in place", async ({
    page,
  }) => {
    await createAccount(page);
    await patchModels(page, (model) => {
      if (model.id === "claude-sonnet-4-6") model.available = true;
    });
    const id = await tierChat(page, "auto");
    await start(page);
    const held = await holdModelSaves(page);
    await openFromSidebar(page, id);
    await trigger(page).click();
    await page.getByTestId(`model-option-${V4_PRO}`).click();
    await page.getByTestId("picker-other-models").click();
    await page.getByTestId("model-option-claude-sonnet-4-6").click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    // Saves go one at a time, so the last choice is the last one stored.
    await expect.poll(() => held.length).toBe(1);
    await held[0]!(500);
    await expect.poll(() => held.length).toBe(2);
    await held[1]!(200);
    await expect.poll(() => storedModel(page, id)).toBe("claude-sonnet-4-6");
    await expect(trigger(page)).toHaveAttribute(
      "aria-label",
      "Claude Sonnet 4.6. Model. Change.",
    );
  });

  test("a failed save puts the stored model back", async ({ page }) => {
    await createAccount(page);
    const id = await tierChat(page, "auto");
    await start(page);
    const held = await holdModelSaves(page);
    await openFromSidebar(page, id);
    await choose(page, [`model-option-${V4_PRO}`]);
    await expect.poll(() => held.length).toBe(1);
    await held[0]!(500);
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
  });

  test("a model chosen while the chat is being created is kept", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/conversations", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    const sent = send(page, "hello");
    await expect(page.getByTestId("user-message-text")).toBeVisible();
    await choose(page, [`model-option-${V4_PRO}`]);
    release();
    // The message keeps the model it was sent with.
    expect(await sent).toMatchObject({ modelId: FLASH });
    await answered(page);
    await expectChoice(page, "DeepSeek V4 Pro", "High");
    const boot = await (
      await page.request.get(`${BE_URL}/api/bootstrap`)
    ).json();
    await expect
      .poll(() => storedModel(page, boot.conversations[0].id))
      .toBe(V4_PRO);
  });
});

test.describe("model picker: what an answer and a failure say", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  for (const guest of [false, true]) {
    test(`a busy model is not called a rate limit${guest ? ", and a guest has nothing to change to" : ""}`, async ({
      page,
    }) => {
      if (!guest) await createAccount(page);
      await start(page);
      await page.route("**/api/conversations/*/messages", (route) =>
        route.fulfill({
          status: 503,
          json: {
            code: "MODEL_UNAVAILABLE",
            severity: "error",
            title: "V4.1 Flash isn't available right now",
            body: "Your message is saved.",
            actions: [{ label: "Try Again", kind: "retry" }],
            retryAfterMs: 30000,
            meta: { modelId: FLASH },
          },
        }),
      );
      await send(page, "hello");
      const error = page.getByTestId("assistant-error");
      await expect(error).toContainText("V4.1 Flash isn't available right now");
      await expect(error).not.toContainText("Rate limited");
      await expect(page.getByTestId("assistant-error-retry")).toHaveText(
        "Try Again",
      );
      await expect(page.getByTestId("assistant-error-retry")).toBeEnabled();
      await expect(
        page.getByTestId("assistant-error-change-model"),
      ).toHaveCount(guest ? 0 : 1);
    });
  }

  test("a note says what else differed, and the export says who answered", async ({
    page,
  }) => {
    await createAccount(page);
    const id = await stubChat(page, (chat) => {
      const answer = chat.messages[1] as unknown as {
        attribution: Record<string, unknown>;
      };
      Object.assign(answer.attribution, {
        modelId: V4_PRO,
        servedModelLabel: "DeepSeek V4 Pro",
        effort: "high",
        requestedModelId: "claude-sonnet-4-6",
        requestedModelLabel: "Claude Sonnet 4.6",
        requestedEffort: "max",
        isByok: false,
        substitution: { reasonCode: "rate_limited", reasonText: "busy" },
      });
    });
    await start(page);
    await openFromSidebar(page, id);
    await expect(page.getByTestId("attribution-substitution")).toHaveText(
      "DeepSeek V4 Pro answered instead of Claude Sonnet 4.6, which had too many requests. It ran at High, not Max. It counts toward your monthly limit, not your Anthropic key.",
    );
    const credit = "DeepSeek V4 Pro · High effort, instead of Claude Sonnet 4.6";
    const menuItem = async (name: string) => {
      await page.getByRole("button", { name: "Chat menu" }).click();
      await page.getByRole("menuitem", { name }).click();
    };
    for (const name of ["Download Markdown", "Download Word (.docx)"]) {
      const download = page.waitForEvent("download");
      await menuItem(name);
      const file = await (await download).createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of file) chunks.push(chunk as Buffer);
      expect(Buffer.concat(chunks).toString()).toContain(credit);
    }
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await menuItem("Copy conversation");
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain(`_${credit}_`);
    // The print frame is removed soon after it loads.
    const printed = page.waitForFunction((text) => {
      const frame = document.querySelector<HTMLIFrameElement>(
        'iframe[aria-hidden="true"]',
      );
      return frame?.contentDocument?.body?.textContent?.includes(text);
    }, credit);
    await menuItem("Save as PDF");
    await printed;
  });

  test("a shared page names the model and effort, and puts the switch in the answer", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);
    await choose(page, [`model-option-${V4_PRO}`]);
    await send(page, "FORCE_V4_PRO_DOWN: share it");
    await answered(page);
    const id = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    const share = await page.request.post(
      `${BE_URL}/api/conversations/${id}/share`,
    );
    const { sharePath } = (await share.json()) as { sharePath: string };
    await gotoWithGlass(page, sharePath);
    const line = page.getByTestId("public-attribution");
    await expect(line).toContainText("Answered with DeepSeek V4.1 Flash High");
    await expect(line).not.toContainText("instead of");
    await expect(line).not.toHaveAttribute("aria-label", /instead|Rerouted/);
    const answer = page.getByTestId("public-assistant-message");
    const note = answer.getByTestId("attribution-substitution");
    await expect(note).toHaveText(
      "DeepSeek V4.1 Flash answered instead of DeepSeek V4 Pro, which wasn't available.",
    );
    // After the text and before its sources.
    expect(
      await note.evaluate((node) => {
        const message = node.closest(
          '[data-testid="public-assistant-message"]',
        )!;
        const follows = (a: Element, b: Element) =>
          !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        const sources = [...message.querySelectorAll("*")].find(
          (item) =>
            item.children.length === 0 &&
            item.textContent?.trim() === "3 sources" &&
            follows(node, item),
        );
        return [
          follows(
            message.querySelector('[data-testid="public-assistant-answer"]')!,
            node,
          ),
          !!sources,
        ];
      }),
    ).toEqual([true, true]);

    // The reader chose a model on their own key and the platform paid.
    await page.route("**/api/share/*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const last = body.messages[body.messages.length - 1];
      Object.assign(last.attribution, {
        requestedModelId: "claude-sonnet-4-6",
        requestedModelLabel: "Claude Sonnet 4.6",
      });
      await route.fulfill({ response, json: body });
    });
    await page.reload();
    await expect(note).toContainText("instead of Claude Sonnet 4.6");
    await expect(note).not.toContainText("monthly limit");
  });

  test("a shared research answer says it was researched", async ({ page }) => {
    await createAccount(page);
    await start(page);
    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId("deep-research-toggle").click();
    await page.keyboard.press("Escape");
    await send(page, "compare two sync strategies");
    await page.getByTestId("tool-approve").click();
    await answered(page);
    const id = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    const share = await page.request.post(
      `${BE_URL}/api/conversations/${id}/share`,
    );
    const { sharePath } = (await share.json()) as { sharePath: string };
    await gotoWithGlass(page, sharePath);
    // The approved plan is its own entry; the answer follows it.
    await expect(page.getByTestId("public-attribution").last()).toContainText(
      "Answered by Deep Research on DeepSeek V4.1 Flash",
    );
  });

  test("Regenerate With names its providers and why a model can't take the question", async ({
    page,
  }) => {
    await createAccount(page);
    await patchModels(page, (model) => {
      model.available = true;
      if (model.id === "claude-sonnet-4-6") model.supportsVision = true;
    });
    const id = await stubChat(page, (chat) => {
      chat.messages[0].parts.push({
        type: "attachment",
        id: "a1",
        name: "screen.png",
        mediaType: "image",
        mimeType: "image/png",
        sizeBytes: 10,
        storagePolicy: "transient",
      });
    });
    await start(page);
    await openFromSidebar(page, id);
    const answer = page.getByTestId("assistant-message").last();
    await answer.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Regenerate With" }).click();
    for (const name of ["Anthropic", "OpenAI"]) {
      await expect(page.getByText(name, { exact: true })).toBeVisible();
    }
    for (const name of ["V4.1 Flash", "gpt-4o"]) {
      const row = page.getByRole("menuitem", {
        name: new RegExp(`^${name}\\s*Can't read the image`),
      });
      await expect(row).toHaveAttribute("aria-disabled", "true");
    }
    await expect(
      page.getByTestId("regenerate-with-deepseek-v4-pro-high"),
    ).not.toHaveAttribute("aria-disabled", "true");
    await expect(
      page.getByTestId("regenerate-with-claude-sonnet-4-6-high"),
    ).not.toHaveAttribute("aria-disabled", "true");
  });

  test("with a mouse, headings and footnotes start where the rows' text does", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createAccount(page);
    await start(page);
    await trigger(page).click();
    const pane = page.locator(".g-model-pane");
    await expect(pane.getByTestId(`model-option-${FLASH}`)).toBeVisible();
    await expect
      .poll(() =>
        pane.evaluate((node) => {
          const start = (selector: string) => {
            const element = node.querySelector<HTMLElement>(selector)!;
            return (
              element.getBoundingClientRect().left +
              parseFloat(getComputedStyle(element).paddingLeft)
            );
          };
          const row = start(".g-model-name");
          return [".g-grp > h3", ".g-grp > .g-ft"].map((selector) =>
            Math.round(start(selector) - row),
          );
        }),
      )
      .toEqual([0, 0]);
  });
});

test.describe("model picker: Undo, focus and keys", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  const attach = (page: Page, name: string, mimeType = "text/plain") =>
    page.locator('input[type="file"]').first().setInputFiles({
      name,
      mimeType,
      buffer: Buffer.from(name),
    });
  const chip = (page: Page, name: string) =>
    page.getByRole("button", { name: `Remove ${name}` });

  test("Undo belongs to the chat whose files were removed", async ({ page }) => {
    await createAccount(page);
    await patchModels(page, (model) => {
      if (model.id === V4_PRO) model.supportsAttachments = false;
    });
    const other = await tierChat(page, "auto");
    await start(page);
    await attach(page, "notes.txt");
    await choose(page, [`model-option-${V4_PRO}`]);
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await openFromSidebar(page, other);
    await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  });

  test("Undo keeps files added since, up to four", async ({ page }) => {
    await createAccount(page);
    await patchModels(page, (model) => {
      if (model.id === FLASH) model.supportsVision = true;
      if (model.id === V4_PRO) model.supportsVision = false;
    });
    await start(page);
    await attach(page, "photo.png", "image/png");
    await expect(chip(page, "photo.png")).toBeVisible();
    await choose(page, [`model-option-${V4_PRO}`]);
    await expect(chip(page, "photo.png")).toHaveCount(0);
    for (const name of ["a.txt", "b.txt", "c.txt"]) {
      await attach(page, name);
      await expect(chip(page, name)).toBeVisible();
    }
    await page.getByRole("button", { name: "Undo" }).click();
    for (const name of ["photo.png", "a.txt", "b.txt", "c.txt"]) {
      await expect(chip(page, name)).toBeVisible();
    }
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
  });

  test("Change Model from a blocked Regenerate opens the visible picker", async ({
    page,
  }) => {
    await createAccount(page);
    await patchModels(page, (model) => {
      if (model.id === V4_PRO) model.supportsVision = true;
    });
    const id = await stubChat(page, (chat) => {
      chat.messages[0]!.parts.push({
        type: "attachment",
        id: "a1",
        name: "screen.png",
        mediaType: "image",
        mimeType: "image/png",
        sizeBytes: 10,
        storagePolicy: "transient",
      });
    });
    await start(page);
    await openFromSidebar(page, id);
    // A trigger that is in the page and not on screen comes first.
    await page.evaluate(() => {
      const hidden = document.createElement("button");
      hidden.dataset.testid = "model-mode-trigger";
      hidden.hidden = true;
      document.body.prepend(hidden);
    });
    const answer = page.getByTestId("assistant-message").last();
    await answer.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Regenerate", exact: true }).click();
    await page
      .getByRole("button", { name: "Change Model", exact: true })
      .click();
    await expect(page.getByTestId(`model-option-${V4_PRO}`)).toBeVisible();
  });

  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    test(`focus follows Other Models and back at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await createAccount(page);
      await start(page);
      await trigger(page).click();
      const row = page.getByTestId("picker-other-models");
      await row.focus();
      await page.keyboard.press("Enter");
      const inPage = () =>
        page.evaluate(
          () => !!document.activeElement?.closest(".g-model-pane"),
        );
      await expect.poll(inPage).toBe(true);
      // Every Tab stop on the page can be seen: the two rows and Back. Past its
      // ends a wide popover closes, so the walk stays inside.
      for (const key of ["Tab", "Shift+Tab", "Shift+Tab"]) {
        await page.keyboard.press(key);
        const hidden = await page.evaluate(
          () => !!document.activeElement?.closest(".sr-only"),
        );
        expect(hidden).toBe(false);
      }
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await expect(row).toBeFocused();
      // Close stays reachable for a screen reader on the second page.
      await row.click();
      if (width === 390) {
        await expect(page.getByRole("button", { name: "Close" })).toHaveCount(1);
      }
    });
  }

  test("Home and End choose the first and last model", async ({ page }) => {
    await createAccount(page);
    await start(page);
    await trigger(page).click();
    const flash = page.getByTestId(`model-option-${FLASH}`);
    const pro = page.getByTestId(`model-option-${V4_PRO}`);
    await flash.focus();
    await page.keyboard.press("End");
    await expect(pro).toBeFocused();
    await expect(pro).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Home");
    await expect(flash).toBeFocused();
    await expect(flash).toHaveAttribute("aria-checked", "true");
  });

  test("an unavailable V4 Pro is not said to be chosen after signing in", async ({
    page,
  }) => {
    await patchModels(page, (model) => {
      if (model.id === V4_PRO) model.available = false;
    });
    await start(page);
    await trigger(page).click();
    await page.getByTestId("model-sign-in").click();
    await page.getByText("Create Account", { exact: true }).first().click();
    await page.getByLabel("Email").fill(`picker-${Date.now()}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("supersecret");
    await page
      .getByRole("button", { name: "Create Account", exact: true })
      .last()
      .click();
    await expect(
      page.getByText("Signed in. V4 Pro isn't available right now."),
    ).toBeVisible();
    await expect(page.getByText("This chat uses V4 Pro")).toHaveCount(0);
    await expectChoice(page, "DeepSeek V4.1 Flash", "High");
  });

  for (const [model, line] of [
    [FLASH, "Deep Research on DeepSeek V4.1 Flash"],
    [V4_PRO, "Deep Research on DeepSeek V4.1 Flash, not V4 Pro"],
  ] as const) {
    test(`a researched answer on a chat using ${model} names the research model`, async ({
      page,
    }) => {
      await createAccount(page);
      await start(page);
      if (model === V4_PRO) await choose(page, [`model-option-${V4_PRO}`]);
      await page.getByTestId("composer-more-actions").click();
      await page.getByTestId("deep-research-toggle").click();
      await page.keyboard.press("Escape");
      await send(page, "compare two sync strategies");
      await page.getByTestId("tool-approve").click();
      const answer = await answered(page);
      await expect(answer.getByTestId("message-attribution")).toContainText(
        line,
      );
      if (model === FLASH) {
        await expect(answer.getByTestId("message-attribution")).not.toContainText(
          "not V4",
        );
      }
      // No row wrote this answer: each one answers without research.
      await answer.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Regenerate With" }).click();
      const rows = page.locator('[data-testid^="regenerate-with-deepseek"]');
      await expect(rows).toHaveCount(8);
      await expect(rows.and(page.locator('[aria-checked="true"]'))).toHaveCount(0);
    });
  }
});

test.describe("model picker: the way to keys and tools", () => {
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    test(`Add a Key opens the keys page at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await createAccount(page);
      await start(page);
      await trigger(page).click();
      await page.getByTestId("picker-other-models").click();
      await page.getByRole("button", { name: /Add an Anthropic Key/ }).click();
      await expect(
        page.getByRole("dialog").getByText("Your API Keys").first(),
      ).toBeVisible();
      await expect(page.getByTestId("byok-provider-anthropic")).toBeVisible();
    });
  }

  test("a tool hides the button's arrow on the phone only", async ({ page }) => {
    await createAccount(page);
    await start(page);
    const arrow = trigger(page).locator(".g-model-chev");
    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId("json-mode-toggle").click();
    await page.keyboard.press("Escape");
    await expect(arrow).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(arrow).toBeHidden();
  });
});

test.describe("model picker: the effort's type and colour", () => {
  const style = (page: Page, scope: string) =>
    page
      .locator(`${scope} [data-testid="effort-tag"]:visible`)
      .first()
      .evaluate((node) => {
        const css = getComputedStyle(node);
        return {
          level: node.getAttribute("data-e"),
          italic: css.fontStyle,
          weight: css.fontWeight,
          border: css.borderTopWidth,
          gradient: css.backgroundImage.startsWith("linear-gradient"),
          sameInk: css.color === getComputedStyle(node.parentElement!).color,
          sameSize: css.fontSize === getComputedStyle(node.parentElement!).fontSize,
        };
      });

  test("each effort is italic at the name's size, without a border", async ({
    page,
  }) => {
    await start(page);
    for (const [effort, weight, gradient] of [
      ["off", "600", false],
      ["low", "600", false],
      ["high", "600", true],
      ["max", "700", true],
    ] as const) {
      await choose(page, [`effort-option-${effort}`]);
      expect(await style(page, '[data-testid="model-mode-trigger"]')).toEqual({
        level: effort,
        italic: "italic",
        weight,
        border: "0px",
        gradient,
        sameInk: false,
        sameSize: true,
      });
    }
    // Text under an answer is small, so it takes the solid colour.
    await send(page, "hello");
    await answered(page);
    expect(await style(page, '[data-testid="message-attribution"]')).toMatchObject({
      level: "max",
      italic: "italic",
      gradient: false,
      sameInk: false,
    });
  });

  for (const [name, media] of [
    ["Increase Contrast", { contrast: "more" }],
    ["forced colours", { forcedColors: "active" }],
  ] as const) {
    test(`${name} leaves only the type`, async ({ page }) => {
      await page.emulateMedia(media);
      await start(page);
      await choose(page, ["effort-option-max"]);
      expect(await style(page, '[data-testid="model-mode-trigger"]')).toMatchObject({
        italic: "italic",
        weight: "700",
        gradient: false,
        sameInk: true,
      });
    });
  }
});

test.describe("model picker: a crowded phone row", () => {
  for (const width of [320, 390]) {
    test(`with two tools on nothing in the row overlaps at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      await hideNextDevOverlay(page);
      await createAccount(page);
      await start(page);
      await choose(page, ["effort-option-off"]);
      // Search off, so the globe says something unusual, and both tools on.
      for (const tool of [
        "web-search-toggle",
        "deep-research-toggle",
        "json-mode-toggle",
      ]) {
        await page.getByTestId("composer-more-actions").click();
        await page.getByTestId(tool).click();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId(tool)).toHaveCount(0);
      }
      await page.getByTestId("composer-textarea").fill("Compare the two");
      await expect(trigger(page).getByTestId("effort-tag")).toBeVisible();
      // Pairs of buttons in the row whose boxes cross.
      const crossed = () =>
        page.getByTestId("composer-textarea").evaluate((node) => {
          const boxes = [
            ...node.parentElement!.querySelectorAll(".g-composer-row button"),
          ]
            .map((button) => button.getBoundingClientRect())
            .filter((box) => box.width > 0)
            .sort((a, b) => a.left - b.left);
          return boxes.filter(
            (box, index) => index > 0 && boxes[index - 1]!.right > box.left + 1,
          ).length;
        });
      await expect.poll(crossed).toBe(0);
    });
  }
});

test("at 320 the plain globe goes before the chips lose their X", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await hideNextDevOverlay(page);
  await createAccount(page);
  await start(page);
  // Stands in for a wider font than this machine's.
  await page.addStyleTag({ content: ".g-effort-tag { letter-spacing: 1px; }" });
  await choose(page, ["effort-option-off"]);
  for (const tool of ["deep-research-toggle", "json-mode-toggle"]) {
    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId(tool).click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId(tool)).toHaveCount(0);
  }
  await page.getByTestId("composer-textarea").fill("Compare the two");
  const card = page.locator(".g-composer-card");
  await expect(card).toHaveAttribute("data-fit", "6");
  await expect(page.getByTestId("composer-search-toggle")).toBeHidden();
  await expect(card.locator(".g-composer-tool svg.lucide-x").first()).toBeVisible();
  await expect(card.locator(".g-composer-tool svg.lucide-x").last()).toBeVisible();
});

test("a reopened answer says JSON output only if it used it", async ({ page }) => {
  await createAccount(page);
  await start(page);
  const reopened = async (text: string) => {
    await send(page, text);
    await answered(page);
    await page.reload();
    await start(page);
    const id = await page
      .locator("[data-conversation-id]")
      .first()
      .getAttribute("data-conversation-id");
    await openFromSidebar(page, id!);
    return page.getByTestId("message-attribution").last();
  };

  const plain = await reopened("hello");
  await expect(plain).toContainText("DeepSeek V4.1 Flash");
  await expect(plain).not.toContainText("JSON output");
  await expect(plain).not.toHaveAttribute("aria-label", /JSON/);

  await newChat(page);
  await page.getByTestId("composer-more-actions").click();
  await page.getByTestId("json-mode-toggle").click();
  await page.keyboard.press("Escape");
  const structured = await reopened("Give me a structured result");
  await expect(structured).toContainText("JSON output");
});

test("the effort shrinks only while the crowded row has no room for it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await hideNextDevOverlay(page);
  await createAccount(page);
  await start(page);
  // Stands in for a wider font than this machine's.
  await page.addStyleTag({ content: ".g-effort-tag { letter-spacing: 2px; }" });
  await choose(page, ["effort-option-off"]);
  for (const tool of [
    "web-search-toggle",
    "deep-research-toggle",
    "json-mode-toggle",
  ]) {
    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId(tool).click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId(tool)).toHaveCount(0);
  }
  await page.getByTestId("composer-textarea").fill("Compare the two");
  const card = page.locator(".g-composer-card");
  const tag = trigger(page).getByTestId("effort-tag");
  await expect(card).toHaveAttribute("data-tight", "true");
  await expect(tag).toHaveCSS("font-size", "12px");

  await choose(page, ["effort-option-low"]);
  await expect(tag).toHaveText("Low");
  await expect(card).not.toHaveAttribute("data-tight");
  await expect(tag).toHaveCSS("font-size", "15px");
});

test.describe("model picker: the effort alone on a touch phone", () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const effort of ["High", "Max"]) {
    test(`at 320 the button with only ${effort} is still 44px wide`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await hideNextDevOverlay(page);
      await createAccount(page);
      await start(page);
      await choose(page, [`effort-option-${effort.toLowerCase()}`]);
      for (const tool of ["deep-research-toggle", "json-mode-toggle"]) {
        await page.getByTestId("composer-more-actions").click();
        await page.getByTestId(tool).click();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId(tool)).toHaveCount(0);
      }
      await page.getByTestId("composer-textarea").fill("Compare the two");
      await expect(trigger(page).getByTestId("effort-tag")).toHaveText(effort);
      await expect(trigger(page).locator(".g-model-pill-label")).toBeHidden();
      await expect
        .poll(async () => (await trigger(page).boundingBox())!.width)
        .toBeGreaterThanOrEqual(44);
      await expect
        .poll(() =>
          page.getByTestId("composer-textarea").evaluate((node) => {
            const card = node.parentElement!;
            const tight = [
              ".g-composer-row",
              ".g-composer-tools",
              ".g-composer-tool span",
            ].flatMap((selector) => [...card.querySelectorAll(selector)]);
            return tight.filter(
              (item) => item.scrollWidth > item.clientWidth + 0.5,
            ).length;
          }),
        )
        .toBe(0);
    });
  }
});

// DeepSeek's prices and the footnote follow the time of day, so a test that
// depends on either fixes them. 10:30 AM is as long as a time gets here.
async function pinPrices(page: Page, peak: boolean): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const model of body.models) {
      if (model.providerId !== "deepseek") continue;
      const factor = (peak ? 2 : 1) / (model.isPeakPrice ? 2 : 1);
      model.priceInPerM *= factor;
      model.priceOutPerM *= factor;
      model.isPeakPrice = peak;
      model.priceChangesAt = "2026-01-05T10:30:00Z";
    }
    await route.fulfill({ response, json: body });
  });
}

test.describe("the whole signed-in picker is in view at 1280x800", () => {
  test.use({ locale: "en-US", timezoneId: "UTC" });

  for (const { when, peak, foot } of [
    { when: "off peak", peak: false, foot: "Double at peak hours." },
    { when: "at peak", peak: true, foot: "Peak until 10:30 AM, double." },
  ]) {
    test(`${when}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await pinPrices(page, peak);
      // A short name: the greeting stays on one line, which places the composer.
      const upgraded = await page.request.post(`${BE_URL}/api/auth/upgrade`, {
        data: { email: `yue@r${Date.now()}.example.com`, password: "supersecret" },
      });
      expect(upgraded.ok()).toBe(true);
      await start(page);
      await trigger(page).click();
      await expect(page.getByTestId(`model-option-${V4_PRO}`)).toBeVisible();
      await expect(page.locator(".g-model-popup")).toContainText(
        `Per million tokens. ${foot}`,
      );
      await expect
        .poll(() =>
          page
            .locator(".g-model-popup .g-pane")
            .evaluate((node) => node.scrollHeight - node.clientHeight),
        )
        .toBeLessThanOrEqual(0);
    });
  }
});

async function storedDefaults(
  page: Page,
): Promise<{ defaultModelId: string; defaultEffort: string | null }> {
  const response = await page.request.get(`${BE_URL}/api/bootstrap`);
  return (await response.json()).modelDefaults;
}

// Save a default the way an older client, or another tab, would.
async function storeDefault(
  page: Page,
  change: { defaultTierId: string } | { defaultModelId: string },
): Promise<void> {
  const bootstrap = await page.request.get(`${BE_URL}/api/bootstrap`);
  const { preferences } = await bootstrap.json();
  const saved = await page.request.put(`${BE_URL}/api/preferences`, {
    data: { ...preferences, ...change },
  });
  expect(saved.ok()).toBe(true);
}

async function openSettingsAt(page: Page, section: RegExp): Promise<void> {
  await waitForGlassAreas(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("button", { name: section }).click();
}

function defaultModel(page: Page) {
  return page.getByTestId("default-model").locator(".g-v");
}

async function pickFrom(page: Page, row: string, name: RegExp): Promise<void> {
  await page.getByTestId(row).click();
  await page.getByRole("menuitemradio", { name }).click();
  // The closing menu can still be read. A check made on it would let the next
  // key arrive before a new menu is up, and Escape would close Settings.
  await expect(page.getByRole("menu")).toHaveCount(0);
}

// Change a setting that has nothing to do with the model, and wait for it.
async function toggleReturnKey(page: Page): Promise<void> {
  // Across origins the page can't read the new version, so the first try of a
  // later save may conflict and be sent again.
  const saved = page.waitForResponse(
    (item) =>
      item.request().method() === "PUT" &&
      item.url().endsWith("/api/preferences") &&
      item.status() === 204,
  );
  await page.getByRole("switch", { name: "Return Key Sends" }).click();
  await saved;
}

test.describe("default model and effort in Settings", () => {
  test("a picked model survives a later save of another setting", async ({
    page,
  }) => {
    await createAccount(page);
    await storeDefault(page, { defaultTierId: "smart" });
    await start(page);
    await openSettingsAt(page, /^Chat Defaults/);
    await expect(defaultModel(page)).toHaveText("V4 Pro");
    await pickFrom(page, "default-model", /^V4\.1 Flash/);
    await expect.poll(async () => (await storedDefaults(page)).defaultModelId).toBe(FLASH);
    await toggleReturnKey(page);
    await page.reload();
    await waitForBootstrap(page);
    expect((await storedDefaults(page)).defaultModelId).toBe(FLASH);
    await openSettingsAt(page, /^Chat Defaults/);
    await expect(defaultModel(page)).toHaveText("V4.1 Flash");
  });

  test("a stored Fast keeps Instant when another setting is saved", async ({
    page,
  }) => {
    await createAccount(page);
    await storeDefault(page, { defaultTierId: "fast" });
    await start(page);
    await openSettingsAt(page, /^Chat Defaults/);
    await expect(page.getByTestId("default-effort").locator(".g-v")).toHaveText("Instant");
    await toggleReturnKey(page);
    await page.reload();
    await waitForBootstrap(page);
    expect((await storedDefaults(page)).defaultEffort).toBeNull();
    await expectChoice(page, "DeepSeek V4.1 Flash", "Instant");
  });

  test("a guest with a stored Smart saves settings, and cancelling sign-in changes nothing", async ({
    page,
  }) => {
    await storeDefault(page, { defaultTierId: "smart" });
    await start(page);
    await openSettingsAt(page, /^Chat Defaults/);
    await expect(defaultModel(page)).toHaveText("V4.1 Flash");
    await toggleReturnKey(page);
    expect((await storedDefaults(page)).defaultModelId).toBe(V4_PRO);
    await expect(defaultModel(page)).toHaveText("V4.1 Flash");

    await page.getByTestId("default-model").click();
    const pro = page.getByRole("menuitemradio", { name: /^V4 Pro/ });
    await expect(pro).toHaveAccessibleName(/^V4 Pro\s+Sign in to use V4 Pro\.$/);
    await pro.click();
    await expect(page.getByTestId("guest-sign-in-copy")).toHaveText(
      "Sign in to use V4 Pro. Any account works.",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("guest-sign-in-copy")).toHaveCount(0);
    expect((await storedDefaults(page)).defaultModelId).toBe(V4_PRO);
  });

  test("a sign-in that was cancelled leaves no pending default", async ({
    page,
  }) => {
    await start(page);
    await openSettingsAt(page, /^Chat Defaults/);
    await pickFrom(page, "default-model", /^V4 Pro/);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("guest-sign-in-copy")).toHaveCount(0);

    // Signing in later, for this chat, leaves the default alone.
    await trigger(page).click();
    await page.getByTestId("model-sign-in").click();
    await page.getByText("Create Account", { exact: true }).first().click();
    await page.getByLabel("Email").fill(`default-${Date.now()}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("supersecret");
    await page.getByRole("button", { name: "Create Account", exact: true }).last().click();
    await expect(page.getByText("Signed in. This chat uses V4 Pro.")).toBeVisible();
    expect((await storedDefaults(page)).defaultModelId).toBe(FLASH);
  });

  test("a guest who signs in from the menu gets V4 Pro as the default", async ({
    page,
  }) => {
    await start(page);
    await openSettingsAt(page, /^Chat Defaults/);
    await pickFrom(page, "default-model", /^V4 Pro/);
    await page.getByText("Create Account", { exact: true }).first().click();
    await page.getByLabel("Email").fill(`default-${Date.now()}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill("supersecret");
    await page.getByRole("button", { name: "Create Account", exact: true }).last().click();
    await expect.poll(async () => (await storedDefaults(page)).defaultModelId).toBe(V4_PRO);
    await expectChoice(page, "DeepSeek V4 Pro", "High");
  });

  test("a default whose key was removed stays listed and is kept", async ({
    page,
  }) => {
    await createAccount(page);
    const added = await page.request.put(`${BE_URL}/api/account/byok`, {
      data: { provider: "anthropic", apiKey: "sk-ant-test-0123456789" },
    });
    expect(added.ok()).toBe(true);
    await storeDefault(page, { defaultModelId: "claude-sonnet-4-6" });
    const removed = await page.request.delete(`${BE_URL}/api/account/byok/anthropic`);
    expect(removed.ok()).toBe(true);
    await start(page);
    await openSettingsAt(page, /^Chat Defaults/);
    await toggleReturnKey(page);
    expect((await storedDefaults(page)).defaultModelId).toBe("claude-sonnet-4-6");

    await page.getByTestId("default-model").click();
    const menu = page.getByRole("menu", { name: "Default Model" });
    const options = menu.getByRole("menuitemradio");
    await expect(options).toHaveCount(3);
    const kept = menu.getByRole("menuitemradio", { name: /^Sonnet 4\.6/ });
    await expect(kept).toHaveAttribute("aria-checked", "true");
    await expect(kept).toHaveAttribute("aria-disabled", "true");
    await expect(kept).toContainText("Needs your Anthropic key");
  });

  test("Models and Data lists off-peak prices during peak hours too", async ({
    page,
  }) => {
    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      for (const model of body.models) {
        if (model.id !== FLASH) continue;
        Object.assign(model, {
          isPeakPrice: true,
          priceInPerM: 0.3,
          priceOutPerM: 1.2,
          cacheReadPerM: 0.006,
        });
      }
      await route.fulfill({ response, json: body });
    });
    await start(page);
    await openSettingsAt(page, /^Models and Data/);
    await expect(
      page.getByTestId("directory-model").filter({ hasText: "V4.1 Flash" }),
    ).toContainText("$0.15 in, $0.60 out, $0.003 cached");
    await expect(page.getByTestId("model-directory-dialog")).toContainText(
      "Prices shown are off-peak, per million tokens. They double at peak hours: Monday to Friday",
    );
  });

  test("each OpenAI model lists the efforts it takes", async ({ page }) => {
    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const flash = body.models.find((model: { id: string }) => model.id === FLASH);
      body.models = body.models.filter(
        (model: { providerId: string }) => model.providerId !== "openai",
      );
      for (const [name, efforts] of [
        ["o1", ["low", "high"]],
        ["gpt-5.1", ["off", "low", "high"]],
        ["gpt-4o", []],
      ] as const) {
        body.models.push({
          ...flash,
          id: name,
          name,
          shortName: name,
          providerId: "openai",
          providerLabel: "OpenAI",
          efforts,
        });
      }
      await route.fulfill({ response, json: body });
    });
    await start(page);
    await openSettingsAt(page, /^Models and Data/);
    const row = (name: string) =>
      page.getByTestId("directory-model").filter({ hasText: name });
    await expect(row("o1")).toContainText("Effort can be Low or High");
    await expect(row("gpt-5.1")).toContainText(
      "Effort can be Instant, Low or High",
    );
    await expect(row("gpt-4o")).toContainText("No effort setting");
    await expect(row("gpt-4o")).not.toContainText("Effort can be");
  });

  test("a project takes a model and then inherits again", async ({ page }) => {
    await createAccount(page);
    const created = await page.request.post(`${BE_URL}/api/projects`, {
      data: { name: "Stock" },
    });
    expect(created.ok()).toBe(true);
    const projectModel = async () => {
      const list = await page.request.get(`${BE_URL}/api/bootstrap`);
      return (await list.json()).projects[0].defaultModelId;
    };
    await start(page);
    await openSettingsAt(page, /^Projects and Tags/);
    await page.getByRole("button", { name: "Stock" }).click();
    const row = page.getByTestId("project-default-model").locator(".g-v");
    await expect(row).toHaveText("Inherit (V4.1 Flash)");
    await pickFrom(page, "project-default-model", /^V4 Pro/);
    await expect(row).toHaveText("V4 Pro");
    await expect.poll(projectModel).toBe(V4_PRO);
    await page.getByTestId("project-default-model").click();
    await expect(
      page.getByRole("menuitemradio", { name: /^Inherit/ }),
    ).toContainText("V4.1 Flash, from Settings");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await pickFrom(page, "project-default-model", /^Inherit/);
    await expect(row).toHaveText("Inherit (V4.1 Flash)");
    await expect.poll(projectModel).toBeNull();
  });

  for (const { failure, status, error } of [
    { failure: "a failed save", status: 500, error: undefined },
    {
      failure: "a second version conflict",
      status: 409,
      error: {
        code: "PREFERENCES_STALE",
        severity: "error",
        title: "Preferences are out of date",
        body: "Reload preferences and try the change again.",
        meta: { updatedAt: null },
      },
    },
  ]) {
    test(`${failure} puts both menus and the composer back`, async ({ page }) => {
      await createAccount(page);
      await start(page);
      await openSettingsAt(page, /^Chat Defaults/);
      const refuse = "**/api/preferences";
      await page.route(refuse, (route) =>
        route.fulfill({ status, json: { error } }),
      );
      await pickFrom(page, "default-model", /^V4 Pro/);
      await expect(defaultModel(page)).toHaveText("V4.1 Flash");
      await pickFrom(page, "default-effort", /^Max/);
      await expect(page.getByTestId("default-effort").locator(".g-v")).toHaveText("High");

      // A later save doesn't carry the refused choices.
      await page.unroute(refuse);
      await toggleReturnKey(page);
      expect(await storedDefaults(page)).toMatchObject({
        defaultModelId: FLASH,
        defaultEffort: null,
      });
      await page.keyboard.press("Escape");
      await expectChoice(page, "DeepSeek V4.1 Flash", "High");
    });
  }
});

// o1 takes Low and High only. Stub it as a model the person has a key for.
async function addO1(page: Page): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const flash = body.models.find((model: { id: string }) => model.id === FLASH);
    body.models = body.models.filter((model: { id: string }) => model.id !== "o1");
    body.models.push({
      ...flash,
      id: "o1",
      name: "o1",
      shortName: "o1",
      providerId: "openai",
      providerLabel: "OpenAI",
      requiresAccount: true,
      requiresOwnKey: true,
      available: true,
      efforts: ["low", "high"],
    });
    await route.fulfill({ response, json: body });
  });
}

test.describe("Instant on a model that can't answer without thinking", () => {
  const cannot =
    "o1 can't answer without thinking. Instant is kept for your other chats.";

  test("a saved Instant is explained", async ({ page }) => {
    await createAccount(page);
    await addO1(page);
    await start(page);
    await choose(page, ["effort-option-off"]);
    await trigger(page).click();
    await page.getByTestId("picker-other-models").click();
    await page.getByTestId("model-option-o1").click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("effort-option-low")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByText(cannot, { exact: true })).toBeVisible();
    await expect(page.getByText("Thinks briefly first.")).toHaveCount(0);
  });

  test("a saved Instant is explained for one side of Compare", async ({
    page,
  }) => {
    await createAccount(page);
    await addO1(page);
    await start(page);
    await choose(page, ["effort-option-off"]);
    await page.getByRole("button", { name: "Compare models" }).click();
    await page.getByRole("button", { name: /^First model/ }).click();
    await page.getByTestId("picker-other-models").click();
    await page.getByTestId("model-option-o1").click();
    await page.keyboard.press("Escape");
    await expect(
      page.getByText(
        "o1 can't answer without thinking. For this comparison only.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByText(cannot)).toHaveCount(0);
  });
});

async function openSearchFilters(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByTestId("palette-filter-toggle").click();
  await expect(page.getByTestId("search-filter-model")).toBeVisible();
}

function modelFilterNames(page: Page) {
  return page.getByTestId("search-filter-model").locator("option");
}

test.describe("search, usage and Activity by recorded model", () => {
  test("the Model filter offers the recorded names and filters by the writer", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);
    // Asked of V4 Pro, written by V4.1 Flash.
    await choose(page, [`model-option-${V4_PRO}`]);
    await send(page, "FORCE_V4_PRO_DOWN: zebra switched");
    await answered(page);
    await newChat(page);
    await choose(page, [`model-option-${V4_PRO}`]);
    await send(page, "zebra direct");
    await answered(page);

    await openSearchFilters(page);
    await expect(modelFilterNames(page)).toHaveText([
      "Any",
      "DeepSeek V4 Pro",
      "DeepSeek V4.1 Flash",
    ]);
    await page.getByTestId("search-query-input").fill("zebra");
    const results = page.getByTestId("search-result");
    await expect(results).toHaveCount(2);
    await page.getByTestId("search-filter-model").selectOption("DeepSeek V4.1 Flash");
    await expect(results).toHaveCount(1);
    await expect(results).toContainText("switched");
    await page.getByTestId("search-filter-model").selectOption("DeepSeek V4 Pro");
    await expect(results).toContainText("direct");
    await expect(results).toHaveCount(1);
  });

  test("a failed read of the names keeps the chosen one, and opening again reads them", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);
    await send(page, "zebra one");
    await answered(page);
    await newChat(page);
    await choose(page, [`model-option-${V4_PRO}`]);
    await send(page, "zebra two");
    await answered(page);
    const names = "**/api/conversations/search/models";
    const refuse = () =>
      page.route(names, (route) => route.fulfill({ status: 500, json: {} }));
    const filter = page.getByTestId("search-filter-model");
    const toggle = page.getByTestId("palette-filter-toggle");

    await refuse();
    await openSearchFilters(page);
    await expect(modelFilterNames(page)).toHaveText(["Any"]);
    await page.unroute(names);
    await toggle.click();
    await toggle.click();
    await expect(modelFilterNames(page)).toHaveText([
      "Any",
      "DeepSeek V4 Pro",
      "DeepSeek V4.1 Flash",
    ]);

    await filter.selectOption("DeepSeek V4.1 Flash");
    await toggle.click();
    await refuse();
    await toggle.click();
    // The name not chosen leaves only once the failed read has taken effect.
    await expect(modelFilterNames(page)).toHaveText(["Any", "DeepSeek V4.1 Flash"]);
    await expect(filter).toHaveValue("DeepSeek V4.1 Flash");
  });

  for (const width of [320, 390]) {
    test(`a long model name stays inside the filters at ${width}`, async ({
      page,
    }) => {
      const name = "ft:gpt-4.1-mini-2025-04-14:acme:support-triage:AbCd1234x";
      await page.setViewportSize({ width, height: 844 });
      await page.route("**/api/conversations/search/models", (route) =>
        route.fulfill({ json: [name] }),
      );
      await start(page);
      await page.getByRole("button", { name: "Open sidebar" }).click();
      await page.getByRole("button", { name: "More", exact: true }).click();
      await page.getByTestId("sidebar-advanced-search-mobile").click();
      await expect(modelFilterNames(page)).toHaveText(["Any", name]);

      const filter = page.getByTestId("search-filter-model");
      for (const value of ["", name]) {
        await filter.selectOption(value);
        const overflow = await filter.evaluate((select) => {
          const field = select.parentElement!;
          const area = field.parentElement!;
          const box = field.getBoundingClientRect();
          const bounds = area.getBoundingClientRect();
          return {
            scroll: area.scrollWidth - area.clientWidth,
            left: Math.max(0, bounds.left - box.left),
            right: Math.max(0, box.right - Math.min(bounds.right, innerWidth)),
          };
        });
        expect(overflow).toEqual({ scroll: 0, left: 0, right: 0 });
      }
    });
  }

  test("usage names the answers with no recorded model", async ({ page }) => {
    await createAccount(page);
    await start(page);
    const sent = page.waitForRequest(
      (request) => request.method() === "POST" && request.url().endsWith("/messages"),
    );
    await page.getByTestId("composer-textarea").fill("SLOW: regenerate this one");
    await page.getByTestId("composer-send").click();
    const first = await sent;
    await expect(page.getByTestId("assistant-answer")).toContainText("part 39");
    // A regenerated answer has no model recorded while it streams, and the
    // server groups it under its own name. Start one just before the panel's
    // own request, so the real backend reports that group.
    const regenerate = () =>
      page.evaluate(
        async ({ url, body }) => {
          const response = await fetch(url, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body,
          });
          if (!response.ok) throw new Error(`regenerate: ${response.status}`);
          void response.text();
        },
        {
          url: first.url(),
          body: JSON.stringify({
            ...first.postDataJSON(),
            clientMessageId: crypto.randomUUID(),
            regenerate: true,
          }),
        },
      );
    // The panel asks twice, and the server allows five a minute: fetch once.
    let report: Promise<{ status: number; body: string }> | null = null;
    await page.route("**/api/account/spend**", async (route) => {
      report ??= regenerate().then(async () => {
        const response = await route.fetch();
        return { status: response.status(), body: await response.text() };
      });
      await route.fulfill({ ...(await report), contentType: "application/json" });
    });

    await openSettingsAt(page, /^Usage and Spend/);
    const byModel = page.getByTestId("spend-by-model");
    await expect(byModel).toContainText("Model not recorded");
    await expect(byModel).not.toContainText("Stopped/uncosted");
    const download = page.waitForEvent("download");
    await page.getByTestId("spend-export-csv").click();
    const csv = await readFile(await (await download).path(), "utf8");
    expect(csv).toContain("Model not recorded");
    expect(csv).not.toContain("Stopped/uncosted");
  });

  test("Activity offers Change Model when another model can be used", async ({
    page,
  }) => {
    await createAccount(page);
    await start(page);
    await choose(page, [`model-option-${V4_PRO}`]);
    await send(page, "FORCE_V4_PRO_DOWN: one switched answer");
    await answered(page);
    await openSettingsAt(page, /^Activity/);
    await expect(page.getByTestId("activity-dialog")).toContainText(
      "1 message was answered by a different model than you chose.",
    );
    const change = page.getByTestId("activity-switch-route");
    await expect(change).toHaveText("Change Model");
    await change.click();
    await expect(page.getByTestId(`model-option-${V4_PRO}`)).toBeVisible();
  });

  for (const who of ["a guest", "an account with V4 Pro down and no keys"]) {
    test(`Activity has no Change Model for ${who}`, async ({ page }) => {
      if (who !== "a guest") {
        await createAccount(page);
        await page.route("**/api/bootstrap", async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          for (const model of body.models) {
            if (model.id === V4_PRO) model.available = false;
          }
          await route.fulfill({ response, json: body });
        });
      }
      await start(page);
      await openSettingsAt(page, /^Activity/);
      await expect(page.getByTestId("activity-dialog")).toBeVisible();
      await expect(page.getByText("Account Events")).toBeVisible();
      await expect(page.getByTestId("activity-switch-route")).toHaveCount(0);
    });
  }
});
