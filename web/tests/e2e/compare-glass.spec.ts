// Glass Compare: phone switch, model swap, per-side search, stop, Try Again.

import { expect, test, type Page } from "./coverage-fixture";

import { enableGlass, gotoWithGlass } from "./glass-helpers";
import { signInAsNewAccount, waitForBootstrap } from "./helpers";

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
    // `done` can show a beat before the last words: the Markdown renderer
    // applies text in a transition. This prompt always gets this reply.
    await expect(columns.nth(0).getByTestId("assistant-answer")).toHaveText(
      "Yes, I can help with that.",
    );
    const kept = await columns
      .nth(0)
      .getByTestId("assistant-answer")
      .innerText();

    await pickWideTier(page, 0, "Smart");
    await expect(page.getByText("It starts a new comparison.")).toBeVisible();
    await expect(columns.nth(0).getByTestId("assistant-answer")).toHaveText(kept);
  });

  test("several questions stay on screen", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await enableCompare(page);
    await sendCompare(page, "First compare question");
    await expect(page.getByTestId("compare-column").first()).toBeVisible();
    await expect(
      page.getByTestId("assistant-message").first(),
    ).toHaveAttribute("data-status", "done", { timeout: 15_000 });

    await sendCompare(page, "Second compare question");
    await expect(page.getByText("First compare question")).toBeVisible();
    await expect(page.getByText("Second compare question")).toBeVisible();
    await expect(page.getByTestId("compare-column")).toHaveCount(4);
  });

  test("each side searches on its own", async ({ page }) => {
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
