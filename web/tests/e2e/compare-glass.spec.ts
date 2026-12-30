// Glass Compare: phone switch, model swap, per-side search, stop, Try Again.

import { expect, test, type Locator, type Page } from "./coverage-fixture";

import {
  enableGlass,
  gotoWithGlass,
  hideNextDevOverlay,
  setGlassToolToggle,
} from "./glass-helpers";
import {
  modelModeTrigger,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";
import { BE_URL } from "./shared-config";

async function withoutSmartSearch(page: Page): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      modelTiers?: Array<{
        id: string;
        supportsWebSearch: boolean;
        providerOptions?: Array<{ supportsWebSearch: boolean }>;
      }>;
    };
    if (body.modelTiers) {
      body.modelTiers = body.modelTiers.map((tier) =>
        tier.id === "smart"
          ? {
              ...tier,
              supportsWebSearch: false,
              providerOptions: tier.providerOptions?.map((option) => ({
                ...option,
                supportsWebSearch: false,
              })),
            }
          : tier,
      );
    }
    await route.fulfill({ response, json: body });
  });
}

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

async function pickWideTier(
  page: Page,
  slot: 0 | 1,
  tierLabel: string,
): Promise<void> {
  const menuName = slot === 0 ? "First model" : "Second model";
  if ((await page.getByRole("menu").count()) > 0) {
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: menuName }).click();
  await page
    .getByRole("menu", { name: menuName })
    .getByRole("menuitemradio", { name: new RegExp(`^${tierLabel}\\b`) })
    .click();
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

async function grantPro(page: Page): Promise<void> {
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const upgrade = await page.request.post(`${BE_URL}/api/auth/upgrade`, {
    data: { email: `compare-pro-${unique}@example.com`, password: "pro-e2e-pass" },
  });
  expect(upgrade.ok()).toBe(true);
  const checkout = await page.request.post(`${BE_URL}/api/billing/checkout`, {
    data: { kind: "pro_subscription" },
  });
  expect(checkout.ok()).toBe(true);
  const { url } = (await checkout.json()) as { url: string };
  const userId = new URL(url, BE_URL).searchParams.get("user");
  const webhook = await page.request.post(`${BE_URL}/api/billing/webhook`, {
    data: {
      id: `evt_compare_${unique}`,
      type: "customer.subscription.created",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: `sub_compare_${unique}`,
          customer: `cus_compare_${unique}`,
          status: "active",
          current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
          metadata: { user_id: userId },
        },
      },
    },
  });
  expect(webhook.ok()).toBe(true);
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

  test("wide menus list a tier that is not already selected", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await enableCompare(page);
    await page.getByRole("button", { name: "First model" }).click();
    const menu = page.getByRole("menu", { name: "First model" });
    await expect(menu.getByRole("menuitemradio", { name: /^Smart\b/ })).toBeVisible({
      timeout: 10_000,
    });
    await menu.getByRole("menuitemradio", { name: /^Smart\b/ }).click();
    await expect(page.getByTestId("compare-slot-0")).toContainText("Smart");
  });

  test("mouse model pills are 36 px tall", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    for (const width of [1440, 820]) {
      await page.setViewportSize({ width, height: 900 });
      await enableCompare(page);
      const pill = page.getByRole("button", { name: "First model" });
      await expect(pill).toBeVisible();
      const box = await pill.boundingBox();
      expect(Math.round(box?.height ?? 0)).toBe(36);
      await page.getByRole("button", { name: "Close Compare" }).click();
      await expect(page.getByTestId("compare-view")).toHaveCount(0);
    }
  });

  test("choosing the other side's model swaps the two", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await enableCompare(page);
    await expect(page.getByTestId("compare-tier-bar")).toBeVisible();

    const first = page.getByTestId("compare-slot-0");
    const second = page.getByTestId("compare-slot-1");
    const firstBefore = (await first.innerText()).trim();
    const secondBefore = (await second.innerText()).trim();
    expect(firstBefore).not.toEqual(secondBefore);

    await first.getByRole("button").click();
    const secondLabel = secondBefore.split(/\s+/)[0] ?? secondBefore;
    const firstLabel = firstBefore.split(/\s+/)[0] ?? firstBefore;
    await page
      .getByRole("menuitemradio", { name: new RegExp(`^${secondLabel}\\b`) })
      .click();

    await expect(first).toContainText(secondLabel);
    await expect(second).toContainText(firstLabel);
  });

  test("changing models keeps answers until the next send", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await enableCompare(page);
    await pickWideTier(page, 0, "Fast");
    await pickWideTier(page, 1, "Smart");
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

    await pickWideTier(page, 0, "Smart");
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
    await withoutSmartSearch(page);

    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableCompare(page);
    await pickWideTier(page, 0, "Fast");
    await pickWideTier(page, 1, "Smart");

    const bodies: Array<{ webSearch?: boolean; tierId?: string }> = [];
    page.on("request", (request) => {
      if (request.method() !== "POST") return;
      if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
      bodies.push(
        request.postDataJSON() as { webSearch?: boolean; tierId?: string },
      );
    });

    await sendCompare(page, "Compare one side cannot search");
    await expect.poll(() => bodies.length, { timeout: 15_000 }).toBe(2);
    expect(bodies.find((body) => body.tierId === "fast")?.webSearch).toBe(true);
    expect(bodies.find((body) => body.tierId === "smart")?.webSearch).not.toBe(
      true,
    );

    const fastColumn = page.locator(
      '[data-testid="compare-column"][data-tier="fast"]',
    );
    const smartColumn = page.locator(
      '[data-testid="compare-column"][data-tier="smart"]',
    );
    await expect(fastColumn.getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    await expect(smartColumn.getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    await expect(fastColumn).toHaveAttribute("data-search-state", "requested");
    await expect(smartColumn).toHaveAttribute("data-search-state", "unsupported");
    await expect(smartColumn.getByText("Smart can't search the web.")).toBeVisible({
      timeout: 15_000,
    });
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
    const button = page.getByRole("button", { name: "First model" });
    const outer = await box(frame);
    const inner = await box(button);
    expect(Math.round(inner.width)).toBe(Math.round(outer.width));
    expect(
      await button.evaluate((node) =>
        Number.parseFloat(getComputedStyle(node).borderRadius),
      ),
    ).toBeGreaterThanOrEqual(inner.height / 2);
    await page.mouse.click(outer.x + outer.width - 4, outer.y + outer.height / 2);
    await expect(page.getByRole("menu", { name: "First model" })).toBeVisible();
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

  test("Auto is not offered, and an Auto chat compares Fast first", async ({
    page,
  }) => {
    await openCompare(page, 1280);
    await expect(page.getByTestId("compare-slot-0")).toContainText("Fast");
    await expect(page.getByTestId("compare-slot-1")).toContainText("Smart");
    await page.getByRole("button", { name: "First model" }).click();
    const options = page
      .getByRole("menu", { name: "First model" })
      .getByRole("menuitemradio");
    await expect(options).toHaveCount(2);
    await expect(options.filter({ hasText: "Auto" })).toHaveCount(0);
  });

  test("a chosen model goes first, against the best other one", async ({
    page,
  }) => {
    await enableGlass(page);
    await grantPro(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    // The current picker's menu, once open, is not swapped for the glass one.
    await expect(
      page.locator('[data-glass-mount="model-mode-picker-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await modelModeTrigger(page).click();
    // V4 Pro is what Compare's "Smart" side runs.
    const v4Pro = page.getByTestId("model-option-deepseek-v4-pro");
    await v4Pro.click();
    await expect(v4Pro).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("radiogroup", { name: "Model" })).toHaveCount(0);
    await enableCompare(page);
    await expect(page.getByTestId("compare-slot-0")).toContainText("Smart");
    await expect(page.getByTestId("compare-slot-1")).toContainText("Pro");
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

  test("Can't search follows this chat's Web Search setting", async ({
    page,
  }) => {
    await withoutSmartSearch(page);
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setGlassToolToggle(page, "web-search-toggle", false);
    await enableCompare(page);
    await page.getByRole("button", { name: "First model" }).click();
    const smart = page.getByRole("menuitemradio", { name: /^Smart/ });
    await expect(smart).toBeVisible();
    await expect(smart).not.toContainText("Can't search");
    // A bootstrap request may still be in the route when the test ends.
    await page.unrouteAll({ behavior: "wait" });
  });

  test("a side that can't search says so above its model name", async ({
    page,
  }) => {
    await withoutSmartSearch(page);
    await openCompare(page, 1280, { signedIn: true });
    await sendCompare(page, "One side without search");
    await expectDone(page, 2);
    const column = page.locator('[data-testid="compare-column"][data-tier="smart"]');
    const note = column.getByText("Smart can't search the web.");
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
    // Columns in order: first question Fast, Smart, then the second's.
    for (const [index, side, asked] of [
      [0, "Fast", /first question/],
      [3, "Smart", /for Second question/],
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
          '[aria-expanded="true"]:is([aria-label="3 sources, Fast"], [aria-label="3 sources, Smart"])',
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
    await openCompare(page, 1280);
    const tiers: (string | undefined)[] = [];
    page.on("request", (request) => {
      if (request.method() !== "POST") return;
      if (!/\/api\/conversations\/[^/]+\/messages$/.test(request.url())) return;
      tiers.push((request.postDataJSON() as { tierId?: string }).tierId);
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
    expect(tiers[2]).toBe("smart");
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
      await openCompare(page, width);
      await page.route("**/api/conversations/*/messages", async (route) => {
        const request = route.request();
        if (
          request.method() !== "POST" ||
          (request.postDataJSON() as { tierId?: string }).tierId !== "fast"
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
      // The chat's own model, Auto, can't search; both sides can.
      await page.route("**/api/bootstrap", async (route) => {
        const response = await route.fetch();
        const body = (await response.json()) as {
          modelTiers: Array<{
            id: string;
            supportsWebSearch: boolean;
            providerOptions?: Array<{ supportsWebSearch: boolean }>;
          }>;
        };
        for (const tier of body.modelTiers.filter((t) => t.id === "auto")) {
          tier.supportsWebSearch = false;
          for (const option of tier.providerOptions ?? []) {
            option.supportsWebSearch = false;
          }
        }
        await route.fulfill({ response, json: body });
      });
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
      await page.unrouteAll({ behavior: "wait" });
    });
  }

  test("Can't search follows the provider this chat uses", async ({ page }) => {
    // A second provider, chosen by this account, whose Smart can't search.
    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as {
        preferences: { defaultProviderId?: string };
        modelTiers: Array<{
          id: string;
          providerOptions?: Array<{
            providerId: string;
            label: string;
            status?: string;
            supportsWebSearch: boolean;
          }>;
        }>;
      };
      for (const tier of body.modelTiers) {
        const options = tier.providerOptions ?? [];
        if (options[0]) {
          options.push({
            ...options[0],
            providerId: "alt",
            label: "Alt",
            // Without a platform key the copied route says "unavailable",
            // and a chat never starts on such a provider.
            status: "available",
            supportsWebSearch: tier.id !== "smart",
          });
        }
      }
      body.preferences.defaultProviderId = "alt";
      await route.fulfill({ response, json: body });
    });
    await openCompare(page, 1280, { signedIn: true });
    // The model button names a model, not a provider. Only Alt's Smart can't
    // search, so the line on Smart alone shows this chat uses Alt.
    await page.getByRole("button", { name: "First model" }).click();
    await expect(
      page.getByRole("menuitemradio", { name: /^Smart/ }),
    ).toContainText("Can't search");
    await expect(
      page.getByRole("menuitemradio", { name: /^Fast/ }),
    ).not.toContainText("Can't search");
    await page.unrouteAll({ behavior: "wait" });
  });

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
