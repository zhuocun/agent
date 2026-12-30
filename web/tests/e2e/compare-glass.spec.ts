// Glass Compare: phone switch, model swap, per-side search, stop, Try Again.

import { expect, test, type Locator, type Page } from "./coverage-fixture";

import {
  enableGlass,
  gotoWithGlass,
  hideNextDevOverlay,
  holdScript,
  setGlassToolToggle,
} from "./glass-helpers";
import {
  createAccount,
  modelModeTrigger,
  openFromSidebar,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";
import { BE_URL } from "./shared-config";

async function enableCompare(page: Page): Promise<void> {
  const phone = (page.viewportSize()?.width ?? 1280) < 768;
  if (phone) {
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitem", { name: "Compare Models" }).click();
  } else {
    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByPlaceholder("Search actions & chats…");
    await expect(input).toBeVisible({ timeout: 10_000 });
    await input.fill("Compare");
    await page.getByRole("option", { name: "Compare models" }).click();
  }
  await expect(page.getByTestId("compare-view")).toBeVisible({ timeout: 15_000 });
  await expect(
    page.locator("[data-glass-mount='compare-view-glass']").first(),
  ).toBeAttached();
}

const FLASH = "deepseek-flash";
const V4_PRO = "deepseek-v4-pro";
const SIDES = ["First", "Second"] as const;

function sideButton(page: Page, slot: 0 | 1): Locator {
  return page.getByRole("button", { name: new RegExp(`^${SIDES[slot]} model:`) });
}

async function pickSide(
  page: Page,
  slot: 0 | 1,
  testIds: string[],
): Promise<void> {
  await sideButton(page, slot).click();
  for (const id of testIds) await page.getByTestId(id).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(testIds[0]!)).toHaveCount(0);
}

type Sent = { modelId?: string; effort?: string; webSearch?: boolean };

function sentBodies(page: Page): Sent[] {
  const bodies: Sent[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
    bodies.push(request.postDataJSON() as Sent);
  });
  return bodies;
}

type StubModel = { id: string; available: boolean; supportsWebSearch: boolean };

async function patchModels(
  page: Page,
  patch: (model: StubModel) => void,
): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.models.forEach(patch);
    await route.fulfill({ response, json: body });
  });
}

const SONNET = "claude-sonnet-4-6";

// A chat on Claude Sonnet, opened; `key` is whether its key is still there.
async function openClaudeChat(page: Page, key: boolean): Promise<void> {
  await enableGlass(page);
  await hideNextDevOverlay(page);
  await createAccount(page);
  const added = await page.request.put(`${BE_URL}/api/account/byok`, {
    data: { provider: "anthropic", apiKey: "sk-ant-test-0123456789" },
  });
  expect(added.ok()).toBe(true);
  const created = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedModelId: SONNET },
  });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  const sent = await page.request.post(
    `${BE_URL}/api/conversations/${id}/messages`,
    {
      data: {
        clientMessageId: crypto.randomUUID(),
        modelId: SONNET,
        text: "a claude chat",
      },
    },
  );
  expect(sent.ok()).toBe(true);
  if (!key) {
    const removed = await page.request.delete(
      `${BE_URL}/api/account/byok/anthropic`,
    );
    expect(removed.ok()).toBe(true);
  }
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await openFromSidebar(page, id);
  await expect(page.getByTestId("assistant-message")).toHaveCount(1);
}

async function signUp(page: Page): Promise<void> {
  await page.getByText("Create Account", { exact: true }).first().click();
  await page.getByLabel("Email").fill(`compare-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("supersecret");
  await page
    .getByRole("button", { name: "Create Account", exact: true })
    .last()
    .click();
  await expect(page.getByTestId("guest-sign-in-copy")).toHaveCount(0);
}

async function closeCompare(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Close Compare" }).click();
  await expect(page.getByTestId("compare-view")).toHaveCount(0);
}

// A model that can't search, in the list Compare reads.
async function withoutProSearch(page: Page): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const model of body.models) {
      if (model.id === V4_PRO) model.supportsWebSearch = false;
    }
    await route.fulfill({ response, json: body });
  });
}

async function sendCompare(page: Page, text: string): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  await field.fill(text);
  await field.press("Enter");
}

async function openCompare(
  page: Page,
  width: number,
  options: { signedIn?: boolean } = {},
): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await enableGlass(page);
  await hideNextDevOverlay(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  if (options.signedIn) await signInAsNewAccount(page);
  await enableCompare(page);
}

async function expectDone(page: Page, count: number): Promise<void> {
  await expect(
    page.locator('[data-testid="assistant-message"][data-status="done"]'),
  ).toHaveCount(count, { timeout: 15_000 });
}

async function box(locator: Locator) {
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  return rect!;
}

test.describe("glass compare", () => {
  test("phone shows one column and the Model to show switch", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await enableCompare(page);

    await expect(
      page.getByRole("radiogroup", { name: "Model to show" }),
    ).toBeVisible();
    const tabs = page.getByTestId("compare-tab");
    await expect(tabs).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Back to chat" })).toBeVisible();

    await sendCompare(page, "Compare on a phone");
    const columns = page.getByTestId("compare-column");
    await expect(columns).toHaveCount(2);
    await expect(columns.nth(0)).toBeVisible();
    await expect(columns.nth(1)).toBeHidden();

    await tabs.nth(1).click();
    await expect(columns.nth(0)).toBeHidden();
    await expect(columns.nth(1)).toBeVisible();
    await expect(columns.nth(1).getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
  });

  test("each side picks its own model and effort, for the comparison only", async ({
    page,
  }) => {
    await openCompare(page, 1280, { signedIn: true });
    const composer = modelModeTrigger(page);
    await expect(composer).toHaveAccessibleName(
      "V4.1 Flash · High + V4 Pro · High. Models being compared. Change.",
    );
    await pickSide(page, 1, [`model-option-${FLASH}`, "effort-option-max"]);
    await expect(sideButton(page, 1)).toHaveAccessibleName(
      "Second model: V4.1 Flash · Max. Change.",
    );
    // One model at two efforts is named once.
    await expect(composer).toHaveAccessibleName(
      "V4.1 Flash · High + Max. Models being compared. Change.",
    );
    const bodies = sentBodies(page);
    await sendCompare(page, "Two efforts");
    await expectDone(page, 2);
    expect(bodies.map((body) => [body.modelId, body.effort]).sort()).toEqual([
      [FLASH, "high"],
      [FLASH, "max"],
    ]);
    // Neither the person's effort nor their default model moved.
    const stored = await page.request.get(`${BE_URL}/api/bootstrap`);
    expect((await stored.json()).modelDefaults).toMatchObject({
      defaultModelId: FLASH,
      defaultEffort: null,
    });
  });

  test("equal sides can't be sent until one changes", async ({ page }) => {
    await openCompare(page, 390, { signedIn: true });
    const bodies = sentBodies(page);
    await page.getByRole("button", { name: "Change Models" }).click();
    const second = page.getByTestId("compare-side-1");
    await second.getByRole("button", { name: "Second model, V4 Pro" }).click();
    await page.getByTestId(`model-option-${FLASH}`).click();
    await expect(
      page.getByText("Both sides are the same. Change a model or an effort."),
    ).toBeVisible();
    // Both sides and the last line, without scrolling.
    await expect
      .poll(() =>
        second.evaluate((node) => {
          const pane = node.closest(".g-pane")!;
          return pane.scrollHeight - pane.clientHeight;
        }),
      )
      .toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await page.getByTestId("composer-textarea").fill("Nothing to compare");
    await expect(page.getByTestId("model-note")).toContainText(
      "Both sides are V4.1 Flash · High. Change one to compare.",
    );
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    await page.getByTestId("composer-textarea").press("Enter");
    await page.getByRole("button", { name: "Change models", exact: true }).click();
    await second.getByTestId("effort-option-low").click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("model-note")).toHaveCount(0);
    expect(bodies).toHaveLength(0);
    await page.getByTestId("composer-send").click();
    await expectDone(page, 2);
  });

  test("a side that switches to the other's model says so", async ({ page }) => {
    await openCompare(page, 1280, { signedIn: true });
    await sendCompare(page, "FORCE_V4_PRO_DOWN: same answer twice");
    await expectDone(page, 2);
    const note = "Both answers now come from the same model and effort.";
    // In the switched answer's own note, after what happened.
    await expect(
      page
        .getByTestId("compare-column")
        .nth(1)
        .getByTestId("attribution-substitution"),
    ).toContainText(`which wasn't available. ${note}`);
    await expect(page.getByTestId("compare-column").nth(0)).not.toContainText(note);
  });

  test("at 320 with the largest text, two Instant sides leave the placeholder whole", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await enableGlass(page);
    await hideNextDevOverlay(page);
    await createAccount(page);
    await gotoWithGlass(page, "/?text=AX5");
    await waitForBootstrap(page);
    // The old picker is shown until the new one arrives, and stays once open.
    await expect(
      page.locator("[data-glass-mount='model-mode-picker-glass']"),
    ).toBeAttached();
    await modelModeTrigger(page).click();
    await page.getByTestId("effort-option-off").click();
    await page.keyboard.press("Escape");
    await enableCompare(page);
    await expect(modelModeTrigger(page)).toHaveAccessibleName(
      "V4.1 Flash · Instant + V4 Pro · Instant. Models being compared. Change.",
    );
    const field = page.getByTestId("composer-textarea");
    // Whole or gone, never cut off.
    await expect
      .poll(() =>
        field.evaluate((node: HTMLTextAreaElement) => {
          const style = getComputedStyle(node);
          const canvas = document.createElement("canvas").getContext("2d")!;
          canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          return canvas.measureText(node.placeholder).width - node.clientWidth;
        }),
      )
      .toBeLessThanOrEqual(0);
    await expect(field).toHaveAccessibleName("Message Glassbell");
    const card = await box(page.locator(".g-composer-card"));
    const pill = await box(modelModeTrigger(page));
    expect(pill.height).toBeGreaterThanOrEqual(44);
    expect(pill.x + pill.width).toBeLessThanOrEqual(card.x + card.width);
  });

  test("a side without its key can't be sent", async ({ page }) => {
    await openClaudeChat(page, false);
    const bodies = sentBodies(page);
    await enableCompare(page);
    const line = "Sonnet 4.6 needs your Anthropic key.";
    await expect(page.getByTestId("model-note")).toContainText(line);
    await page.getByTestId("composer-textarea").fill("No key");
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    await page.getByTestId("composer-textarea").press("Enter");
    await page.getByRole("button", { name: "Change models", exact: true }).click();
    await page
      .getByTestId("compare-side-0")
      .getByRole("button", { name: "First model, Sonnet 4.6" })
      .click();
    const kept = page.getByTestId(`model-option-${SONNET}`);
    await expect(kept).toHaveAttribute("aria-checked", "true");
    await expect(kept).toHaveAttribute("aria-disabled", "true");
    await expect(kept).toContainText("Needs your Anthropic key");
    await page.keyboard.press("Escape");
    await expect(kept).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("compare-side-0")).toHaveCount(0);
    // The picker over its column keeps it too.
    await sideButton(page, 0).click();
    const row = page.getByTestId(`model-option-${SONNET}`);
    await expect(row).toHaveAttribute("aria-checked", "true");
    await expect(row).toHaveAttribute("aria-disabled", "true");
    await expect(row).toContainText("Needs your Anthropic key");
    expect(bodies).toHaveLength(0);
  });

  test("Claude compares with V4.1 Flash while V4 Pro is unavailable", async ({
    page,
  }) => {
    await patchModels(page, (model) => {
      if (model.id === V4_PRO) model.available = false;
    });
    await openClaudeChat(page, true);
    await enableCompare(page);
    await expect(sideButton(page, 0)).toHaveAccessibleName(
      "First model: Sonnet 4.6. Change.",
    );
    await expect(sideButton(page, 1)).toHaveAccessibleName(
      "Second model: V4.1 Flash · High. Change.",
    );
    await expect(page.getByTestId("model-note")).toHaveCount(0);
    await page.unrouteAll({ behavior: "wait" });
  });

  test("a changed pair stays for this account only", async ({ page }) => {
    await openCompare(page, 1280);
    await pickSide(page, 1, ["effort-option-low"]);
    await closeCompare(page);
    await enableCompare(page);
    await expect(sideButton(page, 1)).toHaveAccessibleName(
      "Second model: V4.1 Flash · Low. Change.",
    );
    await closeCompare(page);

    await modelModeTrigger(page).click();
    await page.getByTestId("model-sign-in").click();
    await signUp(page);
    await enableCompare(page);
    // The first opening again: the chat, now on V4 Pro, against V4.1 Flash,
    // and not the Low the guest left.
    await expect(sideButton(page, 0)).toHaveAccessibleName(
      "First model: V4 Pro · High. Change.",
    );
    await expect(sideButton(page, 1)).toHaveAccessibleName(
      "Second model: V4.1 Flash · High. Change.",
    );
  });

  test("signing in from a side leaves the chat's model alone", async ({
    page,
  }) => {
    await openCompare(page, 1280);
    await sideButton(page, 1).click();
    await page.getByTestId("model-sign-in").click();
    await signUp(page);
    await expect(sideButton(page, 1)).toHaveAccessibleName(
      "Second model: V4 Pro · Instant. Change.",
    );
    await expect(page.getByTestId("toast-glass")).toContainText("Signed in.");
    await expect(page.getByText("This chat uses V4 Pro")).toHaveCount(0);
    await closeCompare(page);
    await expect(modelModeTrigger(page)).toHaveAccessibleName(
      "DeepSeek V4.1 Flash · High. Model and effort. Change.",
    );
  });

  test("when neither side can search, the globe says so for both", async ({
    page,
  }) => {
    // Another model still can, so the globe stays.
    await patchModels(page, (model) => {
      if (model.id === FLASH || model.id === V4_PRO) {
        model.supportsWebSearch = false;
      } else if (model.id === SONNET) {
        model.available = true;
        model.supportsWebSearch = true;
      }
    });
    await openCompare(page, 1280, { signedIn: true });
    const globe = page.getByTestId("composer-search-toggle");
    await expect(globe).toHaveAccessibleName(
      "Can't Search with either model. Change models.",
    );
    await globe.click();
    await expect(page.getByTestId("compare-side-0")).toBeVisible();
    await page.unrouteAll({ behavior: "wait" });
  });

  test("a guest compares V4.1 Flash at two efforts", async ({ page }) => {
    await openCompare(page, 1280);
    await expect(modelModeTrigger(page)).toHaveAccessibleName(
      "V4.1 Flash · High + Instant. Models being compared. Change.",
    );
    const bodies = sentBodies(page);
    await sendCompare(page, "As a guest");
    await expectDone(page, 2);
    expect(bodies.map((body) => [body.modelId, body.effort]).sort()).toEqual([
      [FLASH, "high"],
      [FLASH, "off"],
    ]);
  });

  test("mouse model pills are 36 px tall", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    for (const width of [1440, 820]) {
      await page.setViewportSize({ width, height: 900 });
      await enableCompare(page);
      const pill = sideButton(page, 0);
      await expect(pill).toBeVisible();
      const box = await pill.boundingBox();
      expect(Math.round(box?.height ?? 0)).toBe(36);
      await page.getByRole("button", { name: "Close Compare" }).click();
      await expect(page.getByTestId("compare-view")).toHaveCount(0);
    }
  });

  test("changing models keeps answers until the next send", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableCompare(page);
    await sendCompare(page, "Keep these answers");
    const columns = page.getByTestId("compare-column");
    await expect(columns.nth(0).getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    await expect(columns.nth(0).getByTestId("assistant-answer")).toContainText("help with that.");
    // textContent, as toHaveText below reads it: the chat's answer holds a
    // hidden link that innerText leaves out.
    const kept = await columns
      .nth(0)
      .getByTestId("assistant-answer")
      .textContent();
    expect(kept).not.toBeNull();

    await pickSide(page, 0, ["effort-option-low"]);
    await expect(page.getByText("It starts a new comparison.")).toBeVisible();
    await expect(columns.nth(0).getByTestId("assistant-answer")).toHaveText(kept!);
  });

  test("several questions stay on screen", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await enableCompare(page);
    await sendCompare(page, "First compare question");
    await expect(page.getByTestId("compare-column").first()).toBeVisible();
    // Enter sends nothing while either side is still answering.
    await expect(
      page.locator('[data-testid="assistant-message"][data-status="done"]'),
    ).toHaveCount(2, { timeout: 15_000 });

    await sendCompare(page, "Second compare question");
    await expect(page.getByText("First compare question")).toBeVisible();
    await expect(page.getByText("Second compare question")).toBeVisible();
    await expect(page.getByTestId("compare-column")).toHaveCount(4);
  });

  test("each side searches on its own", async ({ page }) => {
    await withoutProSearch(page);
    await openCompare(page, 1280, { signedIn: true });
    const bodies = sentBodies(page);
    await sendCompare(page, "Compare one side cannot search");
    await expect.poll(() => bodies.length, { timeout: 15_000 }).toBe(2);
    expect(bodies.find((body) => body.modelId === FLASH)?.webSearch).toBe(true);
    expect(bodies.find((body) => body.modelId === V4_PRO)?.webSearch).not.toBe(true);

    const flash = page.locator(`[data-testid="compare-column"][data-model="${FLASH}"]`);
    const pro = page.locator(`[data-testid="compare-column"][data-model="${V4_PRO}"]`);
    await expectDone(page, 2);
    await expect(flash).toHaveAttribute("data-search-state", "requested");
    await expect(pro).toHaveAttribute("data-search-state", "unsupported");
    await expect(pro.getByText("V4 Pro can't search the web.")).toBeVisible();
    // A bootstrap request may still be in the route when the test ends.
    await page.unrouteAll({ behavior: "wait" });
  });

  test("one side can fail while the other continues", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await enableCompare(page);

    let posts = 0;
    await page.route("**/api/conversations/*/messages", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      posts += 1;
      if (posts === 1) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            title: "Compare side failed",
            status: 500,
          }),
        });
        return;
      }
      await route.continue();
    });

    await sendCompare(page, "One side fails");
    const columns = page.getByTestId("compare-column");
    await expect(columns.nth(1).getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    await expect(columns.nth(0).getByTestId("compare-column-retry")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("phone Stop stops both sides", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableCompare(page);
    await sendCompare(page, "HOLD_SEARCH: phone compare stop");
    await expect(page.getByRole("button", { name: "Stop generating" })).toBeVisible({
      timeout: 15_000,
    });
    await page
      .getByRole("button", { name: "Stop generating" })
      .evaluate((button) => {
        (button as HTMLButtonElement).click();
      });
    const columns = page.getByTestId("compare-column");
    await expect(columns).toHaveCount(2);
    await expect(columns.nth(0).getByTestId("compare-column-retry")).toBeVisible({
      timeout: 15_000,
    });
    await expect(columns.nth(1).getByTestId("compare-column-retry")).toHaveCount(1);
    await expect(page.getByText("You stopped this response.")).toHaveCount(2);
  });

  test("phone Change Models stays 44 px tall", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await enableCompare(page);
    const change = page.getByRole("button", { name: "Change Models" });
    await expect(change).toBeVisible();
    const box = await change.boundingBox();
    expect(Math.round(box?.height ?? 0)).toBe(44);
  });

  test("Stop stops both sides and Try Again reruns one side", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableCompare(page);

    const bodies: Array<{ webSearch?: boolean }> = [];
    page.on("request", (request) => {
      if (request.method() !== "POST") return;
      if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
      bodies.push(request.postDataJSON() as { webSearch?: boolean });
    });

    await sendCompare(page, "HOLD_SEARCH: compare stop");
    await expect(page.getByRole("button", { name: "Stop generating" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Stop generating" }).click();
    const retry = page.getByTestId("compare-column-retry").first();
    await expect(retry).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("You stopped this response.").first()).toBeVisible();

    const beforeRetry = bodies.length;
    await retry.click();
    await expect
      .poll(() => bodies.length, { timeout: 15_000 })
      .toBe(beforeRetry + 1);
    expect(bodies[beforeRetry]?.webSearch).toBe(true);
  });

  test("both sides can stream together and keep unequal lengths", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableCompare(page);
    await sendCompare(page, "HOLD_SEARCH: stream both sides");
    const columns = page.getByTestId("compare-column");
    await expect(page.getByRole("button", { name: "Stop generating" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(columns.nth(0).getByTestId("assistant-message")).toBeVisible({
      timeout: 15_000,
    });
    await expect(columns.nth(1).getByTestId("assistant-message")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(columns.nth(0).getByTestId("compare-column-retry")).toBeVisible({
      timeout: 15_000,
    });
    await columns.nth(1).getByTestId("compare-column-retry").click();
    await expect(columns.nth(1).getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    const stoppedAnswer = columns.nth(0).getByTestId("assistant-answer");
    const finishedAnswer = columns.nth(1).getByTestId("assistant-answer");
    await expect(finishedAnswer).toBeVisible({ timeout: 15_000 });
    const stopped =
      (await stoppedAnswer.count()) > 0 ? await stoppedAnswer.innerText() : "";
    const finished = await finishedAnswer.innerText();
    expect(finished.length).toBeGreaterThan(stopped.length);
  });
});

test.describe("glass compare follows the design", () => {
  test("questions and answers are the chat's, with Copy alone", async ({
    page,
  }) => {
    await openCompare(page, 390);
    await sendCompare(page, "Draw it like a chat");
    await expectDone(page, 2);

    const view = page.getByTestId("compare-view");
    await expect(
      view.locator('[data-glass-mount="user-message-glass"]'),
    ).toHaveCount(1);
    await expect(
      view.locator('[data-glass-mount="assistant-message-glass"]'),
    ).toHaveCount(2);
    const column = page.getByTestId("compare-column").first();
    await expect(column.getByRole("button", { name: "Copy" })).toBeVisible();
    await expect(
      view.getByRole("button", {
        name: /More actions|Helpful|Not helpful|Regenerate|Edit/,
      }),
    ).toHaveCount(0);

    // One 18 px gutter, not the list's and the bubble's on top of each other.
    const bubble = await box(view.getByTestId("user-message-text"));
    expect(Math.round(bubble.x + bubble.width)).toBe(390 - 18);
  });

  test("Copy stays visible with a mouse, and the chat still hides its own", async ({
    page,
  }) => {
    await openCompare(page, 1280);
    await sendCompare(page, "Copy at rest");
    await expectDone(page, 2);
    await page.mouse.move(0, 0);
    const opacity = (locator: Locator) =>
      locator.evaluate((node) => {
        let value = 1;
        for (let el: Element | null = node; el; el = el.parentElement) {
          value *= Number(getComputedStyle(el).opacity);
        }
        return value;
      });
    const copy = page.getByTestId("compare-column").first().getByTestId("copy");
    await expect.poll(() => opacity(copy)).toBe(1);

    await page.getByRole("button", { name: "Close Compare" }).click();
    await sendCompare(page, "A normal chat answer");
    await expectDone(page, 1);
    await page.mouse.move(0, 0);
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await expect.poll(() => opacity(page.getByTestId("copy"))).toBe(0);
  });

  test("the phone page sits under the toolbar and the scrim", async ({
    page,
  }) => {
    await openCompare(page, 390);
    const tabs = page.getByRole("radiogroup", { name: "Model to show" });
    // Toolbar at 10 px plus its 44 px, then the switch's 6 px: 4 px above the
    // prototype's 64, which has a taller top inset.
    expect(Math.round((await box(tabs)).y)).toBe(60);
    const title = await box(page.getByRole("heading", { name: "Compare" }));
    expect(Math.abs(title.x + title.width / 2 - 195)).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "Change Models" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    // By selector: the open dialog hides the page from role queries.
    const covered = await page.locator(".g-compare-phone-tools").evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const hit = document.elementFromPoint(
        rect.left + rect.width / 4,
        rect.top + rect.height / 2,
      );
      return !node.contains(hit);
    });
    expect(covered).toBe(true);
  });

  for (const width of [820, 1280]) {
    test(`at ${width} px the title is Compare and each model sits over its column`, async ({
      page,
    }) => {
      await openCompare(page, width);
      await sendCompare(page, "Line the models up");
      await expectDone(page, 2);

      const headings = page.getByRole("heading", { level: 1 });
      await expect(headings).toHaveCount(1);
      await expect(headings).toHaveText("Compare");
      expect((await box(headings)).width).toBeLessThanOrEqual(1);

      const columns = page.getByTestId("compare-column");
      const first = await box(columns.nth(0));
      const second = await box(columns.nth(1));
      const left = await box(page.locator(".g-compare-pill").nth(0));
      const right = await box(page.locator(".g-compare-pill").nth(1));
      // 10 px outside the column's text, unless the toolbar's left buttons
      // are in the way.
      const plate = page.locator(".g-tb-plate.left");
      const clear = (await plate.count())
        ? (await box(plate)).x + (await box(plate)).width + 8
        : 0;
      expect(Math.abs(left.x - Math.max(first.x - 10, clear))).toBeLessThanOrEqual(1);
      expect(Math.abs(right.x - (second.x - 10))).toBeLessThanOrEqual(1);
      expect(left.x + left.width).toBeLessThanOrEqual(first.x + first.width);

      // Both columns are as wide as each other, whatever they say.
      const answers = page.getByTestId("assistant-message");
      for (const index of [0, 1]) {
        expect(Math.round((await box(answers.nth(index))).width)).toBe(
          Math.round((await box(columns.nth(index))).width),
        );
      }
    });
  }

  test("a model button fills its frame and rounds with it", async ({ page }) => {
    await openCompare(page, 1280);
    const frame = page.locator(".g-compare-pill").first();
    const button = sideButton(page, 0);
    const outer = await box(frame);
    const inner = await box(button);
    expect(Math.round(inner.width)).toBe(Math.round(outer.width));
    expect(
      await button.evaluate((node) =>
        Number.parseFloat(getComputedStyle(node).borderRadius),
      ),
    ).toBeGreaterThanOrEqual(inner.height / 2);
    await page.mouse.click(outer.x + outer.width - 4, outer.y + outer.height / 2);
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  for (const width of [390, 1280]) {
    test(`at ${width} px a second question goes to the top and stays`, async ({
      page,
    }) => {
      await openCompare(page, width);
      await sendCompare(page, "First question");
      await expectDone(page, 2);
      await sendCompare(page, "SLOW: second question");

      const question = page.getByText("SLOW: second question");
      const toolbar = page.locator(".g-toolbar");
      const gap = async () => {
        const bar = await box(toolbar);
        return Math.round((await box(question)).y - (bar.y + bar.height));
      };
      // The bubble's own 18 px above, plus the wide page's 10 px.
      const pinned = width < 768 ? 18 : 28;
      await expect.poll(gap).toBe(pinned);
      await expectDone(page, 4);
      expect(await gap()).toBe(pinned);
    });
  }

  test("Stop during a search leaves only the note and Try Again", async ({
    page,
  }) => {
    await openCompare(page, 1280, { signedIn: true });
    await sendCompare(page, "HOLD_SEARCH: stop while searching");
    const column = page.getByTestId("compare-column").first();
    // The held search, listed in the work line's steps.
    await expect(column.getByTestId("web-search-run")).toContainText(
      "searching",
      { timeout: 15_000 },
    );
    await page.getByRole("button", { name: "Stop generating" }).click();

    for (const stopped of await page.getByTestId("compare-column").all()) {
      await expect(stopped.getByTestId("compare-column-retry")).toBeVisible();
      await expect(stopped.getByText("You stopped this response.")).toBeVisible();
      await expect(stopped.getByText(/search/i)).toHaveCount(0);
      await expect(stopped.getByTestId("reasoning-panel")).toBeHidden();
      await expect(stopped.getByTestId("copy")).toHaveCount(0);
      await expect(stopped.locator(".g-foot")).toHaveCount(0);
      // Try Again keeps its own width, at the left.
      const retry = await box(stopped.getByTestId("compare-column-retry"));
      const whole = await box(stopped);
      expect(Math.round(retry.x)).toBe(Math.round(whole.x));
      expect(retry.width).toBeLessThan(whole.width / 2);
    }
  });

  test("Stop mid answer keeps the text, its model and Copy", async ({ page }) => {
    await openCompare(page, 1280);
    await sendCompare(page, "SLOW: stop mid answer");
    const column = page.getByTestId("compare-column").first();
    await expect(column.getByTestId("assistant-answer")).toContainText("part 1", {
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(column.getByTestId("compare-column-retry")).toBeVisible();
    await expect(column.getByText("You stopped this response.")).toHaveCount(1);
    await expect(column.getByTestId("assistant-answer")).toContainText("part 1");
    await expect(column.getByRole("button", { name: "Copy" })).toBeVisible();
    await expect(column.locator(".g-compare-foot .g-attr")).toHaveText(/\S/);
  });

  test("a chosen model goes first, against the other one", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await expect(
      page.locator('[data-glass-mount="model-mode-picker-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await modelModeTrigger(page).click();
    const v4Pro = page.getByTestId(`model-option-${V4_PRO}`);
    await v4Pro.click();
    await expect(v4Pro).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("radiogroup", { name: "Model" })).toHaveCount(0);
    await enableCompare(page);
    await expect(sideButton(page, 0)).toHaveAccessibleName(
      "First model: V4 Pro · High. Change.",
    );
    await expect(sideButton(page, 1)).toHaveAccessibleName(
      "Second model: V4.1 Flash · High. Change.",
    );
  });

  test("arrow keys move the phone switch and its focus", async ({ page }) => {
    await openCompare(page, 390);
    const tabs = page.getByTestId("compare-tab");
    await tabs.nth(0).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(1)).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(0)).toBeFocused();
    await expect(tabs.nth(0)).toHaveAttribute("aria-checked", "true");
  });

  for (const on of [true, false]) {
    test(`with Web Search ${on ? "on" : "off"}, a model that can't search ${on ? "says so" : "says nothing"}`, async ({
      page,
    }) => {
      await withoutProSearch(page);
      await enableGlass(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await signInAsNewAccount(page);
      await setGlassToolToggle(page, "web-search-toggle", on);
      await enableCompare(page);
      await sideButton(page, 0).click();
      const pro = page.getByTestId(`model-option-${V4_PRO}`);
      await expect(pro).toBeVisible();
      await expect(pro).toContainText("$");
      await expect(pro.getByText("Can't search")).toHaveCount(on ? 1 : 0);
      await expect(
        page.getByTestId(`model-option-${FLASH}`).getByText("Can't search"),
      ).toHaveCount(0);
      // A bootstrap request may still be in the route when the test ends.
      await page.unrouteAll({ behavior: "wait" });
    });
  }

  test("a side that can't search says so above its model name", async ({
    page,
  }) => {
    await withoutProSearch(page);
    await openCompare(page, 1280, { signedIn: true });
    await sendCompare(page, "One side without search");
    await expectDone(page, 2);
    const column = page.locator(`[data-testid="compare-column"][data-model="${V4_PRO}"]`);
    const note = column.getByText("V4 Pro can't search the web.");
    // Footnote size, the same as the model name under it.
    await expect(note).toHaveCSS(
      "font-size",
      await column
        .locator(".g-compare-foot .g-attr")
        .evaluate((node) => getComputedStyle(node).fontSize),
    );
    expect((await box(note)).y).toBeLessThan(
      (await box(column.locator(".g-compare-foot"))).y,
    );
    // A bootstrap request may still be in the route when the test ends.
    await page.unrouteAll({ behavior: "wait" });
  });

  test("Change Models insets its cards 24 px and closes from the header", async ({
    page,
  }) => {
    await openCompare(page, 390);
    await page.getByRole("button", { name: "Change Models" }).click();
    const dialog = page.getByRole("dialog");
    const card = dialog.locator(".g-card").first();
    await expect.poll(async () => Math.round((await box(card)).x)).toBe(24);
    await expect(dialog.getByRole("button", { name: "Done" })).toHaveCount(0);
  });

  test("each question and side keeps its own sources", async ({ page }) => {
    await openCompare(page, 1280, { signedIn: true });
    await sendCompare(page, "first question");
    await expectDone(page, 2);
    await sendCompare(page, "Second question");
    await expectDone(page, 4);

    const columns = page.getByTestId("compare-column");
    // Columns in order: first question's two sides, then the second's.
    for (const [index, side, asked] of [
      [0, "V4.1 Flash · High", /first question/],
      [3, "V4 Pro · High", /for Second question/],
    ] as const) {
      const button = columns
        .nth(index)
        .getByRole("button", { name: `3 sources, ${side}`, exact: true });
      await button.click();
      const pane = page.getByRole("complementary", { name: `3 Sources · ${side}` });
      await expect(pane).toBeVisible();
      await expect(pane.getByTestId("source-card")).toHaveCount(3);
      for (const card of await pane.getByTestId("source-card").all()) {
        await expect(card).toContainText(asked);
      }
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(
        columns.locator(
          '[aria-expanded="true"]:is([aria-label="3 sources, V4.1 Flash · High"], [aria-label="3 sources, V4 Pro · High"])',
        ),
      ).toHaveCount(1);
      await expect(
        columns.nth(index).getByTestId("citation-marker").first(),
      ).toHaveAccessibleName(`Source 1, ${side}`);
    }
  });

  test("a failed side has one Try Again, in the error box, for itself", async ({
    page,
  }) => {
    await openCompare(page, 1280, { signedIn: true });
    const tiers: (string | undefined)[] = [];
    page.on("request", (request) => {
      if (request.method() !== "POST") return;
      if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
      tiers.push((request.postDataJSON() as Sent).modelId);
    });
    await sendCompare(page, "FORCE_ERROR: both sides fail");

    const columns = page.getByTestId("compare-column");
    for (const column of await columns.all()) {
      const error = column.getByTestId("assistant-error");
      await expect(error).toBeVisible({ timeout: 15_000 });
      await expect(
        column.getByRole("button", { name: "Try Again" }),
      ).toHaveCount(1);
      const retry = await box(error.getByTestId("compare-column-retry"));
      const status = await box(error.getByTestId("assistant-error-status"));
      expect(Math.round(retry.y)).toBe(Math.round(status.y));
      expect(Math.round(retry.height)).toBe(Math.round(status.height));
    }

    expect(tiers).toHaveLength(2);
    await columns.nth(1).getByTestId("compare-column-retry").click();
    await expect.poll(() => tiers.length).toBe(3);
    expect(tiers[2]).toBe(V4_PRO);
    // The rerun fails the same way. The other side was never resent.
    await expect(columns.nth(1).getByTestId("assistant-error")).toBeVisible({
      timeout: 15_000,
    });
    expect(tiers).toHaveLength(3);
  });

  for (const width of [390, 1280]) {
    test(`at ${width} px a blocked side offers editing and review, not Try Again`, async ({
      page,
    }) => {
      await openCompare(page, width, { signedIn: true });
      await page.route("**/api/conversations/*/messages", async (route) => {
        const request = route.request();
        if (
          request.method() !== "POST" ||
          (request.postDataJSON() as Sent).modelId !== FLASH
        ) {
          await route.continue();
          return;
        }
        // The envelope of `_safety_blocked` in the API's conversations route.
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "SAFETY_BLOCKED",
              severity: "warning",
              title: "Message blocked",
              body: "The message could not be sent because it matched a configured safety rule.",
              meta: { reasonCode: "configured_blocklist", source: "message" },
            },
          }),
        });
      });
      await sendCompare(page, "A blocked question");

      const columns = page.getByTestId("compare-column");
      const blocked = columns.nth(0);
      await expect(blocked.getByTestId("assistant-error")).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        blocked.getByRole("button", { name: "Try Again" }),
      ).toHaveCount(0);
      await expect(
        blocked.getByRole("button", { name: "Request Review" }),
      ).toBeVisible();
      const edit = blocked.getByRole("button", { name: "Edit Message" });
      await expect(edit).toBeVisible();

      const field = page.getByTestId("composer-textarea");
      await expect(field).toHaveValue("");
      await edit.click();
      await expect(field).toHaveValue("A blocked question");
      await expect(field).toBeFocused();

      if (width < 768) await page.getByTestId("compare-tab").nth(1).click();
      const other = columns.nth(1);
      await expect(other.getByTestId("assistant-message")).toHaveAttribute(
        "data-status",
        "done",
        { timeout: 15_000 },
      );
      await expect(other.getByTestId("assistant-answer")).toBeVisible();
      await expect(other.getByRole("button", { name: "Copy" })).toBeVisible();
      await expect(other.getByTestId("assistant-error")).toHaveCount(0);
    });
  }

  for (const width of [390, 1280]) {
    test(`at ${width} px the composer's globe, in place of plus, switches this chat`, async ({
      page,
    }) => {
      await openCompare(page, width, { signedIn: true });
      const bodies: Array<{ webSearch?: boolean }> = [];
      const saved: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "PUT" && request.url().includes("preferences")) {
          saved.push(request.url());
        }
        if (request.method() !== "POST") return;
        if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
        bodies.push(request.postDataJSON() as { webSearch?: boolean });
      });

      const field = page.getByTestId("composer-textarea");
      const globe = page.getByTestId("composer-search-toggle");
      await expect(page.getByTestId("composer-more-actions")).toBeHidden();
      // On a phone at rest a globe that matches Settings stays out of the way.
      await field.focus();
      await expect(globe).toHaveAccessibleName(
        "Web Search on. Turn off for this chat.",
      );
      const card = await box(page.locator(".g-composer-card"));
      const spot = await box(globe);
      // Where plus sits: at the card's left edge.
      expect(spot.x - card.x).toBeLessThanOrEqual(8);

      await globe.click();
      await expect(globe).toHaveAccessibleName(
        "Search Off for this chat. Turn on.",
      );
      await sendCompare(page, "Without the web");
      await expectDone(page, 2);
      expect(bodies.map((body) => body.webSearch === true)).toEqual([
        false,
        false,
      ]);
      expect(saved).toEqual([]);

      // Still this chat's choice after Compare closes.
      await page
        .getByRole("button", {
          name: width < 768 ? "Back to chat" : "Close Compare",
        })
        .click();
      await expect(page.getByTestId("compare-view")).toHaveCount(0);
      await expect(page.getByTestId("composer-more-actions")).toBeVisible();
      await field.focus();
      await expect(globe).toHaveAttribute("aria-label", /Search Off|Can't Search/);
    });
  }

  for (const width of [390, 1280]) {
    test(`at ${width} px Compare hides the tools it doesn't send, and keeps them for the chat`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await enableGlass(page);
      await hideNextDevOverlay(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await signInAsNewAccount(page);

      const chips = page.getByRole("button", {
        name: /on for this message\. Remove\.$/,
      });
      const card = page.locator(".g-composer-card");
      const cardHeight = async () => Math.round((await box(card)).height);
      const leave = () =>
        page
          .getByRole("button", {
            name: width < 768 ? "Back to chat" : "Close Compare",
          })
          .click();

      // The Compare composer with no tool on.
      await enableCompare(page);
      await expect(card).toHaveAttribute("data-compare", "true");
      await expect.poll(cardHeight).toBeGreaterThan(0);
      const plain = await cardHeight();
      await leave();
      await expect(page.getByTestId("compare-view")).toHaveCount(0);

      await setGlassToolToggle(page, "json-mode-toggle", true);
      await setGlassToolToggle(page, "deep-research-toggle", true);
      await expect(chips).toHaveCount(2);

      await enableCompare(page);
      await expect(chips).toHaveCount(0);
      await expect.poll(cardHeight).toBe(plain);

      const bodies: Array<Record<string, unknown>> = [];
      page.on("request", (request) => {
        if (request.method() !== "POST") return;
        if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
        bodies.push(request.postDataJSON() as Record<string, unknown>);
      });
      // A hidden chip does not take the room for the globe's word either.
      await page.getByTestId("composer-textarea").focus();
      await page.getByTestId("composer-search-toggle").click();
      await expect(page.getByTestId("composer-search-toggle")).toHaveText(
        "Search Off",
      );
      await sendCompare(page, "Neither tool goes along");
      // Read the requests first: a research turn would pause and never finish.
      await expect.poll(() => bodies.length).toBe(2);
      for (const body of bodies) {
        expect(body).not.toHaveProperty("responseFormat");
        expect(body).not.toHaveProperty("agenticMode");
      }
      await expectDone(page, 2);

      await leave();
      await expect(
        page.getByRole("button", {
          name: "JSON Output on for this message. Remove.",
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: "Deep Research on for this message. Remove.",
        }),
      ).toBeVisible();
    });
  }
});

// Compare opened while its own glass view, and so the new picker, may be late.
async function openLateCompare(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await enableGlass(page);
  await hideNextDevOverlay(page);
  await createAccount(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await expect(page.locator("[data-glass-mount='composer-glass']")).toBeAttached();
  if (width < 768) {
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitem", { name: "Compare Models" }).click();
  } else {
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByPlaceholder("Search actions & chats…").fill("Compare");
    await page.getByRole("option", { name: "Compare models" }).click();
  }
  await expect(page.getByTestId("compare-view")).toBeVisible();
}

const PICKER_SCRIPT = "model-mode-picker-glass";
const newPicker = (page: Page) =>
  page.locator("[data-glass-mount='model-mode-picker-glass']");

function comparePanel(page: Page): Locator {
  return page.getByRole("dialog", { name: "Compare Models" });
}

test.describe("glass compare with a late picker", () => {
  for (const how of ["is held", "fails"] as const) {
    test(`both ways in open the two-side panel when the picker script ${how}`, async ({
      page,
    }) => {
      if (how === "fails") {
        await page.route(
          (url) => url.href.includes(PICKER_SCRIPT) && !url.href.includes(".css"),
          (route) => route.abort(),
        );
      } else {
        await holdScript(page, PICKER_SCRIPT);
      }
      await openLateCompare(page, 390);
      await page.getByRole("button", { name: "Change Models" }).click();
      await expect(comparePanel(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(comparePanel(page)).toHaveCount(0);
      await modelModeTrigger(page).click();
      await expect(comparePanel(page)).toBeVisible();
    });
  }

  test("a picker script that lands later leaves the open panel alone", async ({
    page,
  }) => {
    const release = await holdScript(page, PICKER_SCRIPT);
    await openLateCompare(page, 390);
    await page.getByRole("button", { name: "Change Models" }).click();
    await comparePanel(page).evaluate((node) => {
      (node as HTMLElement).dataset.kept = "1";
    });
    await release();
    await expect(comparePanel(page)).toHaveAttribute("data-kept", "1");
  });

  for (const width of [390, 1280]) {
    test(`an open old picker gives way cleanly at ${width}`, async ({ page }) => {
      await holdScript(page, PICKER_SCRIPT);
      const release = await holdScript(page, "compare-view-glass");
      await openLateCompare(page, width);
      const left = () =>
        page.evaluate(() => ({
          // Entries that Back would still close an overlay from.
          overlays: (history.state?.oluneOverlays ?? []) as string[],
          html: getComputedStyle(document.documentElement).overflow,
          body: getComputedStyle(document.body).overflow,
        }));
      const before = await left();
      await modelModeTrigger(page).click();
      const old = page.getByText("Web search", { exact: true });
      await expect(old).toBeVisible();
      await release();

      await expect(newPicker(page)).toBeAttached();
      await expect(old).toHaveCount(0);
      await expect(modelModeTrigger(page)).toBeFocused();
      await expect.poll(left).toEqual(before);
      // Nothing left over the page takes the press.
      await modelModeTrigger(page).click();
      await expect(comparePanel(page)).toBeVisible();
    });
  }

  test("focus on the old picker's button moves to the new one", async ({
    page,
  }) => {
    await holdScript(page, PICKER_SCRIPT);
    const release = await holdScript(page, "compare-view-glass");
    await openLateCompare(page, 390);
    await modelModeTrigger(page).focus();
    await release();
    await expect(newPicker(page)).toBeAttached();
    await expect(modelModeTrigger(page)).toBeFocused();
  });

  test("the picker is not replaced under a press", async ({ page }) => {
    await holdScript(page, PICKER_SCRIPT);
    const release = await holdScript(page, "compare-view-glass");
    await openLateCompare(page, 390);
    await modelModeTrigger(page).hover();
    await page.mouse.down();
    await release();
    await expect(newPicker(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(newPicker(page)).toBeAttached();
  });
});
