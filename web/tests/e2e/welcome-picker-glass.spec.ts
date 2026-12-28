import { expect, test, type Page } from "./coverage-fixture";

import { disableGlass, enableGlass, expectGlassOff, gotoWithGlass } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

async function waitForWelcomeGlass(page: Page): Promise<void> {
  await expect(
    page.locator('[data-glass-mount="welcome-screen-glass"]'),
  ).toBeAttached({ timeout: 15_000 });
}

async function startTemporaryChat(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
}

test.describe("glass new chat and model picker", () => {
  test("flag off keeps the current welcome and picker", async ({ page }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.locator("[data-glass-mount]")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Got an idea/ })).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Suggested prompts" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Connect your API key/ }),
    ).toBeVisible();
    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await expect(page.getByTestId("picker-advanced")).toBeVisible();
  });

  test("flag on shows the greeting, notice, and no suggestions", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByTestId("ai-interaction-disclosure")).toHaveText(
      "Glassbell is an AI assistant and can make mistakes. Check important information.",
    );
    await expect(
      page.getByRole("list", { name: "Suggested prompts" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Connect your API key/ }),
    ).toHaveCount(0);
    await expect(page.locator(".g-welcome-bell")).toHaveCount(1);
  });

  test("the AI notice stays on a later new chat", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();

    await page.getByTestId("composer-textarea").fill("Keep the notice");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await expect(page.getByTestId("ai-interaction-disclosure")).toHaveCount(0);

    await page.getByTestId("sidebar-new-chat").click();
    await waitForWelcomeGlass(page);
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();
  });

  test("the picker title is Model", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await expect(page.getByRole("heading", { name: "Model" })).toBeVisible();
    await expect(page.getByText("Model and reasoning")).toHaveCount(0);
    await expect(page.getByTestId("picker-advanced")).toHaveCount(0);
    await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);
    await expect(page.getByTestId("json-mode-toggle")).toHaveCount(0);
    await expect(page.getByTestId("deep-research-toggle")).toHaveCount(0);
  });

  test("a temporary new chat replaces the greeting", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await startTemporaryChat(page);

    await expect(
      page.getByRole("heading", { name: "Temporary Chat", level: 1 }),
    ).toBeVisible();
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Got an idea/ }),
    ).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

    await startTemporaryChat(page);
    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  test("phone Turn Off leaves temporary chat", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await startTemporaryChat(page);

    await expect(
      page.getByRole("heading", { name: "Temporary Chat", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await page
      .locator(".g-welcome")
      .getByRole("button", { name: "Turn Off", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  for (const viewport of [
    { width: 820, height: 1180 },
    { width: 1280, height: 800 },
  ]) {
    test(`a long draft grows the composer downward at ${viewport.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await enableGlass(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await waitForWelcomeGlass(page);
      await expect(
        page.locator('[data-glass-mount="composer-glass"]'),
      ).toBeAttached();

      const card = page.locator(".g-composer-card");
      const heading = page.getByRole("heading", { level: 1 });
      // The composer has docked into the welcome screen once it is fixed there.
      await expect(page.locator('[data-home="true"]')).toBeAttached();
      const restingCard = (await card.boundingBox())!;
      const restingHeading = (await heading.boundingBox())!;

      await page
        .getByTestId("composer-textarea")
        .fill(Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n"));
      await expect
        .poll(async () => (await card.boundingBox())!.height)
        .toBeGreaterThan(restingCard.height + 200);

      await expect
        .poll(async () =>
          Math.abs((await card.boundingBox())!.y - restingCard.y),
        )
        .toBeLessThan(2);
      expect(
        Math.abs((await heading.boundingBox())!.y - restingHeading.y),
      ).toBeLessThan(2);
      const grown = (await card.boundingBox())!;
      const notice = (await page
        .getByTestId("ai-interaction-disclosure")
        .boundingBox())!;
      expect(grown.y + grown.height).toBeLessThanOrEqual(notice.y);
    });
  }

  test("Send stays disabled until the app is ready", async ({ page }) => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/bootstrap", async (route) => {
      await held;
      await route.continue();
    });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await expect(page.getByTestId("composer-textarea")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    release?.();
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
  });

  test("model radios move with arrows and name the visible text", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    const group = page.getByRole("radiogroup", { name: "Model" });
    await expect(group).toBeVisible();
    await expectRadioGroupKeyboard(group);
  });

  test("settings model radios move with arrows and name the visible text", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expect(
      page.locator('[data-glass-mount="tier-picker-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await page.getByRole("button", { name: /Change model tier/ }).click();
    const group = page.getByRole("radiogroup", { name: "Model" });
    await expect(group).toBeVisible();
    await expectRadioGroupKeyboard(group);
  });

  test("settings Default model chooses a tier with a click on a wide screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await chooseSettingsTierWithClick(page);
  });

  test("settings Default model chooses a tier with a click on a phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await chooseSettingsTierWithClick(page);
  });

  test("phone Settings stays put while the Model sheet is open", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPhoneSettingsModelSheet(page);
    const settings = page.getByRole("dialog", { name: "Settings" });
    const back = page.locator('button[aria-label="Back to Settings"]');
    await expect(back).toBeAttached();
    const box = await back.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    const blocked = await page.evaluate(
      ({ x, y }) => {
        const node = document.elementFromPoint(x, y);
        return Boolean(node?.closest(".g-scrim, .g-sheet"));
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(blocked).toBe(true);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("radiogroup", { name: "Model" })).toHaveCount(0);
    await expect(settings).toBeVisible();
    await expect(settings.getByText("Default model")).toBeVisible();
    await expect(settings.getByRole("button", { name: "General" })).toHaveCount(
      0,
    );

    await settings.getByRole("button", { name: /Change model tier/ }).click();
    await expect(page.getByRole("radiogroup", { name: "Model" })).toBeVisible();
    await page.locator(".g-sheet").getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("radiogroup", { name: "Model" })).toHaveCount(0);
    await expect(settings.getByText("Default model")).toBeVisible();

    await settings.getByRole("button", { name: /Change model tier/ }).click();
    await expect(page.getByRole("radiogroup", { name: "Model" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("radiogroup", { name: "Model" })).toHaveCount(0);
    await expect(settings).toBeVisible();
    await expect(settings.getByText("Default model")).toBeVisible();

    await settings.getByRole("button", { name: /Change model tier/ }).click();
    const fast = page.getByRole("radio", { name: /^Fast/ });
    await fast.scrollIntoViewIfNeeded();
    await fast.click();
    await expect(
      settings.getByRole("button", { name: "Model: Fast. Change model tier." }),
    ).toBeVisible();
  });

  test("the wide picker shows the full word Extended", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await expect(page.getByRole("heading", { name: "Model" })).toBeVisible();
    const extended = page.getByRole("radio", { name: "Extended" });
    await expect(extended).toBeVisible();
    await expect(extended).toHaveText("Extended");
    const clipped = await extended.evaluate(
      (node) => node.scrollWidth > node.clientWidth + 1,
    );
    expect(clipped).toBe(false);
  });
});

async function openPhoneSettingsModelSheet(page: Page): Promise<void> {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await waitForWelcomeGlass(page);

  await page.getByRole("button", { name: "Open sidebar" }).click();
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings).toBeVisible();
  await settings.getByRole("button", { name: "General" }).click();
  await expect(
    page.locator('[data-glass-mount="tier-picker-glass"]'),
  ).toBeAttached({ timeout: 15_000 });
  const trigger = settings.getByRole("button", { name: /Change model tier/ });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await expect(page.getByRole("radiogroup", { name: "Model" })).toBeVisible();
}

async function chooseSettingsTierWithClick(page: Page): Promise<void> {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await waitForWelcomeGlass(page);

  const account = page.getByRole("button", { name: "Account menu" });
  if (!(await account.isVisible())) {
    await page.getByRole("button", { name: "Open sidebar" }).click();
  }
  await account.click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings).toBeVisible();
  const general = settings.getByRole("button", { name: "General" });
  if (await general.isVisible()) {
    await general.click();
  }
  await expect(
    page.locator('[data-glass-mount="tier-picker-glass"]'),
  ).toBeAttached({ timeout: 15_000 });

  const trigger = settings.getByRole("button", { name: /Change model tier/ });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const group = page.getByRole("radiogroup", { name: "Model" });
  await expect(group).toBeVisible();
  const fast = group.getByRole("radio", { name: /^Fast/ });
  await expect(fast).toBeVisible();
  await fast.scrollIntoViewIfNeeded();
  const reachable = await fast.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const top = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    return top === node || node.contains(top);
  });
  expect(reachable).toBe(true);
  await fast.click();
  await expect(
    settings.getByRole("button", { name: "Model: Fast. Change model tier." }),
  ).toBeVisible();
  await expect(settings).toBeVisible();
}

async function expectRadioGroupKeyboard(
  group: ReturnType<Page["getByRole"]>,
): Promise<void> {
  const radios = group.getByRole("radio");
  await expect(radios).toHaveCount(4);
  const tabStops = await radios.evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).tabIndex),
  );
  expect(tabStops.filter((value) => value === 0)).toHaveLength(1);

  const auto = radios.nth(0);
  const fast = radios.nth(1);
  await auto.focus();
  await expect(auto).toBeFocused();
  await auto.press("ArrowDown");
  await expect(fast).toBeFocused();
  await expect(fast).toHaveAttribute("aria-checked", "true");
  await expect(auto).toHaveAttribute("aria-checked", "false");

  const fastName = ((await fast.getAttribute("aria-label")) ?? "").trim();
  const fastText = ((await fast.innerText()) ?? "").replace(/\s+/g, " ").trim();
  expect(fastName === "Fast").toBe(false);
  expect(fastText.startsWith("Fast")).toBe(true);
  expect(fastText.length).toBeGreaterThan("Fast".length);
  await expect(fast).toHaveAccessibleName(fastText);
}
