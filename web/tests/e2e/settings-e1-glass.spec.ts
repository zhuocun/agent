import { expect, test, type Locator, type Page } from "./coverage-fixture";

import {
  enableGlass,
  glassToolToggleIsOn,
  gotoWithGlass,
  hideNextDevOverlay,
  waitForGlassAreas,
} from "./glass-helpers";
import {
  noteGlass,
  printGlassRecord,
  recordGlassLoading,
} from "./glass-load-record";
import {
  BE_URL,
  createAccount,
  waitForBootstrap,
} from "./helpers";

async function openSettings(page: Page): Promise<void> {
  const openSidebar = page.locator('button[aria-label="Open sidebar"]:visible');
  if ((await openSidebar.count()) > 0) {
    await openSidebar.click();
  }
  await waitForGlassAreas(page);
  // The areas do not include the sidebar. The coverage build can hold its
  // swap for a stylesheet, and a press made meanwhile leaves with the old one.
  await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
    timeout: 15_000,
  });
  noteGlass(page, "glass sidebar in, pressing Account menu");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(
    page.locator('[data-glass-mount="settings-dialog-glass"]'),
  ).toBeAttached();
  await expect(page.getByRole("dialog")).toBeVisible();
}

// Temporary: says when the glass sidebar arrived if a test fails.
test.beforeEach(({ page }) => recordGlassLoading(page));
test.afterEach(async ({ page }, testInfo) => printGlassRecord(page, testInfo));

// A pushed page is inert while it slides in, so click before typing.
async function typeInto(field: Locator, value: string): Promise<void> {
  await field.click();
  await field.fill(value);
  await expect(field).toHaveValue(value);
}

async function fillNamedField(
  page: Page,
  name: string,
  value: string,
): Promise<void> {
  await typeInto(page.getByRole("textbox", { name }), value);
}

async function openChatDefaults(page: Page): Promise<void> {
  const wide = page.getByRole("navigation", { name: "Settings" });
  if (await wide.isVisible()) {
    await wide.getByRole("button", { name: "Chat Defaults" }).click();
    return;
  }
  await page.getByRole("button", { name: "Chat Defaults" }).click();
}

function spendPayload(days: number) {
  const daily = Array.from({ length: days }, (_, i) => ({
    date: `2026-05-${String(i + 1).padStart(2, "0")}`,
    costUsd: i === days - 1 ? 0.3 : i === 0 ? 0.5 : 0,
    messageCount: i === days - 1 ? 1 : i === 0 ? 1 : 0,
  }));
  return {
    rangeDays: days,
    currency: "USD",
    survivingMessagesUsd: 0.8,
    cumulativeMeterUsd: 1.25,
    daily,
    byModel: [],
    byConversation: [],
  };
}

async function mockSpend(page: Page): Promise<void> {
  await page.route(`${BE_URL}/api/account/spend**`, async (route) => {
    const url = new URL(route.request().url());
    const days = Number(url.searchParams.get("days") ?? "30");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(spendPayload(days)),
    });
  });
}

// Glass on, spend stubbed, signed in: a guest has no budget page.
async function openMemberSettings(page: Page): Promise<void> {
  await enableGlass(page);
  await mockSpend(page);
  await createAccount(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await openSettings(page);
}

async function paintedPixel(
  page: Page,
  x: number,
  y: number,
): Promise<number[]> {
  const png = (
    await page.screenshot({ clip: { x, y, width: 1, height: 1 } })
  ).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, png);
}

// A guest's Chat Defaults, with the Default Model row and its menu.
async function openDefaultModel(
  page: Page,
  size: { width: number; height: number },
): Promise<{ row: Locator; menu: Locator }> {
  await page.setViewportSize(size);
  await hideNextDevOverlay(page);
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await openSettings(page);
  await openChatDefaults(page);
  return {
    row: page.getByRole("button", { name: /^Default Model/ }),
    menu: page.getByRole("menu", { name: "Default Model" }),
  };
}

async function openSection(page: Page, name: string): Promise<void> {
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name })
    .click();
}

type Bootstrap = {
  account: { byokKeys?: Array<Record<string, unknown>>; byokEnabled: boolean };
  agenticEnabled: boolean;
  models: Array<{ id: string; available: boolean }>;
  modelTiers: Array<{
    id: string;
    supportsWebSearch: boolean;
    providerRouteStatus: string;
  }>;
};

async function rewriteBootstrap(
  page: Page,
  rewrite: (body: Bootstrap) => void,
): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Bootstrap;
    rewrite(body);
    await route.fulfill({ response, json: body });
  });
}

async function holdRequests(
  page: Page,
  url: string,
  method: string,
): Promise<Array<(failed?: boolean) => Promise<void>>> {
  const held: Array<(failed?: boolean) => Promise<void>> = [];
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    held.push((failed) =>
      failed
        ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" })
        : route.fallback(),
    );
  });
  return held;
}

const PHONE = { width: 390, height: 844 };

async function openPhoneSettings(page: Page, signedIn = false): Promise<void> {
  await page.setViewportSize(PHONE);
  await hideNextDevOverlay(page);
  await enableGlass(page);
  await mockSpend(page);
  if (signedIn) await createAccount(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await openSettings(page);
}

async function swipeBack(page: Page): Promise<void> {
  const box = (await page
    .locator('.g-pane[data-current="true"]')
    .boundingBox())!;
  const y = box.y + Math.min(box.height - 40, 400);
  await page.mouse.move(20, y);
  await page.mouse.down();
  for (let x = 20; x <= 370; x += 35) await page.mouse.move(x, y);
  await page.mouse.up();
}

// The question sits against the control it came from, inside the window.
async function expectBeside(
  popup: Locator,
  anchor: Locator,
  way?: string,
): Promise<void> {
  const view = popup.page().viewportSize()!;
  await expect(async () => {
    const box = (await popup.boundingBox())!;
    const by = (await anchor.boundingBox())!;
    const gapX = Math.max(by.x - (box.x + box.width), box.x - (by.x + by.width));
    const gapY = Math.max(by.y - (box.y + box.height), box.y - (by.y + by.height));
    expect(Math.max(gapX, 0), way).toBeLessThanOrEqual(12);
    expect(Math.max(gapY, 0), way).toBeLessThanOrEqual(12);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height);
  }).toPass({ timeout: 5_000 });
}

const WAYS_BACK: Array<[string, (page: Page) => Promise<unknown>]> = [
  ["header Back", (page) => page.getByTestId("settings-back-button").click()],
  ["Escape", (page) => page.keyboard.press("Escape")],
  ["browser Back", (page) => page.evaluate(() => window.history.back())],
  ["side swipe", swipeBack],
];

// Every way back asks, Keep Editing keeps the input, and Discard Changes
// leaves the page.
async function expectGuardedInput(
  page: Page,
  title: string,
  field: Locator,
  value: string,
): Promise<void> {
  const heading = page.getByRole("heading", { name: title, exact: true });
  await expect(heading).toBeVisible();
  await typeInto(field, value);
  const ask = page.getByRole("alertdialog", { name: "Discard Changes?" });
  for (const [way, goBack] of WAYS_BACK) {
    await goBack(page);
    await expect(ask, way).toBeVisible();
    await expectBeside(ask, page.getByTestId("settings-back-button"));
    await ask.getByRole("button", { name: "Keep Editing" }).click();
    await expect(ask, way).toHaveCount(0);
    await expect(heading, way).toBeVisible();
    await expect(field, way).toHaveValue(value);
  }
  await page.getByTestId("settings-back-button").click();
  await page.getByTestId("discard-settings-changes").click();
  await expect(field).toHaveCount(0);
}

test.describe("glass settings, usage and keys", () => {
  test("usage meter and spend switch are on Usage and Spend", async ({
    page,
  }) => {
    await openMemberSettings(page);
    await expect(page.locator('[data-glass-mount="settings-dialog-glass"]')).toBeAttached();
    const wide = page.getByRole("navigation", { name: "Settings" });
    if (await wide.isVisible()) {
      await wide.getByRole("button", { name: "Usage and Spend" }).click();
    } else {
      await page.getByRole("button", { name: "Usage" }).click();
    }
    await expect(page.locator('[data-glass-mount="usage-meter-glass"]').first()).toBeAttached();
    await expect(page.getByTestId("spend-analytics-panel")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("spend-range-30")).toBeVisible();
    const periodBeforeBudget = await page.evaluate(() => {
      const period = document.querySelector('[data-testid="spend-range-30"]');
      const budget = [...document.querySelectorAll("h3")].find(
        (node) => node.textContent === "Budget",
      );
      if (!period || !budget) return false;
      return Boolean(
        period.compareDocumentPosition(budget) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });
    expect(periodBeforeBudget).toBe(true);
    await expect(page.getByTestId("spend-count-all")).toBeVisible();
    await expect(page.getByTestId("spend-total-cumulative")).toHaveText("$1.25");
    await expect(page.getByTestId("spend-total-surviving")).toHaveCount(0);
    await page.getByTestId("spend-count-kept").click();
    await expect(page.getByTestId("spend-count-kept")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByTestId("spend-total-surviving")).toHaveText("$0.80");
    await expect(page.getByTestId("spend-total-cumulative")).toHaveCount(0);
    await expect(page.getByText("Cumulative meter")).toHaveCount(0);
  });

  test("budget menus open a custom amount page", async ({ page }) => {
    await openMemberSettings(page);
    const wide = page.getByRole("navigation", { name: "Settings" });
    if (await wide.isVisible()) {
      await wide.getByRole("button", { name: "Usage and Spend" }).click();
    } else {
      await page.getByRole("button", { name: "Usage" }).click();
    }
    await page.getByRole("button", { name: "Monthly Budget" }).click();
    await page.getByRole("menuitem", { name: "Custom Amount…" }).click();
    await expect(page.getByTestId("budget-cap-input")).toBeVisible();
    await typeInto(page.getByTestId("budget-cap-input"), "12.5");
    await page.getByTestId("budget-cap-save").click();
    await expect(page.getByRole("button", { name: "Monthly Budget" })).toContainText(
      "$12.50",
    );
  });

  test("theme menu offers Light, Dark and System", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    const wide = page.getByRole("navigation", { name: "Settings" });
    if (await wide.isVisible()) {
      await wide.getByRole("button", { name: "General" }).click();
    }
    await page.getByTestId("theme-toggle").click();
    await expect(page.getByRole("menuitemradio", { name: "Light" })).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "Dark" })).toBeVisible();
    await expect(page.getByRole("menuitemradio", { name: "System" })).toBeVisible();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
  });

  test("guest Chat Defaults shows the shared tools sign-in row", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openChatDefaults(page);
    const row = page.getByTestId("defaults-tools-sign-in");
    await expect(row).toBeVisible();
    await expect(row).toContainText("Web Search and Deep Research");
    await expect(row).toContainText("Sign in to use them.");
    await expect(page.getByTestId("web-search-default")).toHaveCount(0);
  });

  test("signed-in Web Search default off survives a reload on a new chat", async ({
    page,
  }) => {
    await enableGlass(page);
    await createAccount(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    expect(await glassToolToggleIsOn(page, "web-search-toggle")).toBe(true);
    await openSettings(page);
    await openChatDefaults(page);
    const searchDefault = page.getByTestId("web-search-default");
    await expect(searchDefault).toBeVisible();
    await expect(searchDefault).toHaveAttribute("aria-checked", "true");
    await searchDefault.click();
    await expect(searchDefault).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Escape");
    // Closing steps back in history after the key press. A reload that races
    // that step can wait for a load that never comes.
    await expect(page.locator(".g-set")).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => window.history.state?.oluneOverlays ?? null))
      .toBeNull();
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.locator("html")).toHaveAttribute("data-glass", "");
    expect(await glassToolToggleIsOn(page, "web-search-toggle")).toBe(false);
  });

  test("BYOK keys page asks a guest to sign in", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await page.getByTestId("byok-section-toggle").click();
    await expect(page.getByText("Sign In to Add Keys")).toBeVisible();
  });

  test("signed-in Chat Defaults shows Deep Research under next dev", async ({
    page,
  }) => {
    await enableGlass(page);
    await createAccount(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openChatDefaults(page);
    await expect(page.getByRole("switch", { name: "Deep Research" })).toBeVisible({
      timeout: 10_000,
    });
  });

  test("a project name draft does not fill the next New Tag field", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    const wide = page.getByRole("navigation", { name: "Settings" });
    if (await wide.isVisible()) {
      await wide.getByRole("button", { name: "Projects and Tags" }).click();
    } else {
      await page.getByTestId("project-defaults-toggle").click();
    }
    await page.getByRole("button", { name: "New Project" }).click();
    await fillNamedField(page, "Project name", "Keep Me");
    if (await wide.isVisible()) {
      await wide.getByRole("button", { name: "Projects and Tags" }).click();
    } else {
      await page.getByLabel("Back to Projects and Tags").click();
    }
    const discard = page.getByTestId("discard-settings-changes");
    await expect(discard).toBeVisible();
    await discard.click();
    await expect(page.getByRole("button", { name: "New Tag" })).toBeVisible();
    await page.getByRole("button", { name: "New Tag" }).click();
    await expect(page.getByRole("textbox", { name: "Tag name" })).toHaveValue("");
  });

  test("phone header Save creates a project and a tag", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await page.getByTestId("project-defaults-toggle").click();
    await page.getByRole("button", { name: "New Project" }).click();
    await expect(page.getByRole("heading", { name: "New Project" })).toBeVisible();
    await fillNamedField(page, "Project name", "Phone Project");
    await page.getByLabel("Save").click();
    await expect(page.getByRole("button", { name: "Phone Project" })).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: "New Tag" }).click();
    await expect(page.getByRole("heading", { name: "New Tag" })).toBeVisible();
    await fillNamedField(page, "Tag name", "Phone Tag");
    await page.getByLabel("Save").click();
    await expect(page.getByRole("button", { name: "Phone Tag" })).toBeVisible({
      timeout: 10_000,
    });
  });

  test("phone header Save writes Custom Instructions and Custom Amount", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openMemberSettings(page);
    await page.getByTestId("custom-instructions-toggle").click();
    await expect(
      page.getByRole("heading", { name: "Custom Instructions" }),
    ).toBeVisible();
    await expect(page.getByLabel("Save")).toBeVisible();
    await expect(page.getByTestId("custom-instructions-save")).toBeAttached();
    await page.getByTestId("custom-instructions-input").click();
    await page.getByTestId("custom-instructions-input").fill("Keep answers short.");
    await expect(page.getByTestId("custom-instructions-input")).toHaveValue(
      "Keep answers short.",
    );
    await page.getByLabel("Save").click();
    await expect(page.getByText("Instructions saved")).toBeVisible();
    await page.getByTestId("custom-instructions-toggle").click();
    await expect(page.getByTestId("custom-instructions-input")).toHaveValue(
      "Keep answers short.",
    );
    await page.getByLabel("Back to Settings").click();
    await page.getByRole("button", { name: "Usage" }).click();
    await page.getByRole("button", { name: "Monthly Budget" }).click();
    await page.getByRole("menuitem", { name: "Custom Amount…" }).click();
    await expect(page.getByRole("heading", { name: "Custom Amount" })).toBeVisible();
    await page.getByTestId("budget-cap-input").click();
    await page.getByTestId("budget-cap-input").fill("12.5");
    await expect(page.getByTestId("budget-cap-input")).toHaveValue("12.5");
    await page.getByLabel("Save").click();
    await expect(page.getByRole("button", { name: "Monthly Budget" })).toContainText(
      "$12.50",
    );
  });

  test("phone header Save writes a new project and its instructions", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openMemberSettings(page);
    await page.getByTestId("project-defaults-toggle").click();
    await page.getByRole("button", { name: "New Project" }).click();
    await expect(page.getByRole("heading", { name: "New Project" })).toBeVisible();
    await fillNamedField(page, "Project name", "Instr Project");
    await page.getByLabel("Save").click();
    await page.getByRole("button", { name: "Instr Project" }).click();
    await page.getByRole("button", { name: "Project Instructions" }).click();
    await expect(
      page.getByRole("heading", { name: "Project Instructions" }),
    ).toBeVisible();
    await page.getByTestId("project-instructions-input").click();
    await page.getByTestId("project-instructions-input").fill("Use metric units.");
    await expect(page.getByTestId("project-instructions-input")).toHaveValue(
      "Use metric units.",
    );
    await page.getByLabel("Save").click();
    await expect(page.getByRole("button", { name: "Project Instructions" })).toContainText(
      "On",
    );
  });

  test("phone Settings rows show section icons", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    for (const name of [
      "Chat Defaults",
      "Custom Instructions",
      "Memory",
      "Prompt Templates",
      "Projects and Tags",
      "Keyboard Shortcuts",
      "Models and Data Policies",
      "Your API Keys",
      "Activity",
      "Privacy and Data",
      "Platform Status",
    ]) {
      await expect(
        page.getByRole("button", { name }).locator(".g-lead svg"),
      ).toBeVisible();
    }
  });

  test("phone Settings is a sheet whose pages slide", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await expect(page.getByRole("navigation", { name: "Settings" })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Chat Defaults" }).click();
    await expect(page.getByTestId("defaults-tools-sign-in")).toBeInViewport();
    await page.getByLabel("Back to Settings").click();
    await page.getByTestId("byok-section-toggle").click();
    await expect(page.getByText("Sign In to Add Keys")).toBeInViewport();
  });

  test("phone Back asks before it drops custom instructions", async ({
    page,
  }) => {
    await openPhoneSettings(page);
    await page.getByTestId("custom-instructions-toggle").click();
    const field = page.getByTestId("custom-instructions-input");
    await expectGuardedInput(page, "Custom Instructions", field, "Be brief.");
    await page.getByTestId("custom-instructions-toggle").click();
    await expect(field).toHaveValue("");
  });

  test("phone Back asks before it drops a custom amount", async ({ page }) => {
    await openPhoneSettings(page, true);
    await page.getByRole("button", { name: "Usage" }).click();
    const openAmount = async () => {
      await page.getByRole("button", { name: "Monthly Budget" }).click();
      await page.getByRole("menuitem", { name: "Custom Amount…" }).click();
    };
    await openAmount();
    const field = page.getByTestId("budget-cap-input");
    await expectGuardedInput(page, "Custom Amount", field, "7.5");
    await openAmount();
    await expect(field).toHaveValue("");
  });

  test("phone Back asks before it drops a name", async ({ page }) => {
    await openPhoneSettings(page);
    await page.getByTestId("project-defaults-toggle").click();
    await page.getByRole("button", { name: "New Project" }).click();
    const name = page.getByRole("textbox", { name: "Project name" });
    await expectGuardedInput(page, "New Project", name, "Draft name");
  });

  test("phone Back asks before it drops project instructions", async ({
    page,
  }) => {
    await openPhoneSettings(page);
    await page.getByTestId("project-defaults-toggle").click();
    await page.getByRole("button", { name: "New Project" }).click();
    await fillNamedField(page, "Project name", "Guarded");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("button", { name: "Guarded" }).click();
    await page.getByRole("button", { name: "Project Instructions" }).click();
    const instructions = page.getByTestId("project-instructions-input");
    await expectGuardedInput(
      page,
      "Project Instructions",
      instructions,
      "Use metric units.",
    );
  });

  test("phone Back asks before it drops a typed API key", async ({ page }) => {
    await openPhoneSettings(page, true);
    await page.getByTestId("byok-section-toggle").click();
    await page.getByTestId("byok-provider-deepseek").click();
    const field = page.getByLabel("API key", { exact: true });
    await expectGuardedInput(page, "DeepSeek Key", field, "sk-typed-not-saved");

    await page.getByTestId("byok-provider-deepseek").click();
    await typeInto(field, "sk-deepseek-saved-1234");
    await page.getByTestId("byok-key-save").click();
    await expect(page.getByTestId("byok-provider-deepseek")).toContainText(
      "In use",
    );
  });

  test("phone: a press outside Discard Changes? only closes it", async ({
    page,
  }) => {
    await openPhoneSettings(page);
    let saves = 0;
    page.on("request", (request) => {
      if (
        request.method() === "PUT" &&
        request.url().endsWith("/api/preferences")
      ) {
        saves += 1;
      }
    });
    await page.getByTestId("custom-instructions-toggle").click();
    const field = page.getByTestId("custom-instructions-input");
    await typeInto(field, "Be brief.");
    const save = page.getByTestId("custom-instructions-save");
    const box = (await save.boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const back = page.getByTestId("settings-back-button").first();
    const ask = page.getByRole("alertdialog", { name: "Discard Changes?" });
    await back.click();
    // Waits for the question to stop moving before the point is read.
    await ask.getByRole("button", { name: "Keep Editing" }).click({
      trial: true,
    });
    // Save is outside the question, and something covers it.
    expect(
      await page.evaluate(({ x, y }) => {
        const node = document.elementFromPoint(x, y);
        return Boolean(
          node?.closest(
            '[role="alertdialog"], [data-testid="custom-instructions-save"]',
          ),
        );
      }, point),
    ).toBe(false);
    await page.mouse.click(point.x, point.y);
    await expect(ask).toHaveCount(0);
    await expect(field).toHaveValue("Be brief.");
    expect(saves).toBe(0);
    // The draft is still unsaved, and Save works once the question is gone.
    await back.click();
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Keep Editing" }).click();
    await expect(ask).toHaveCount(0);
    await save.click();
    await expect.poll(() => saves).toBe(1);
  });

  test("phone: Settings opened from the chat list dims what is behind it", async ({
    page,
  }) => {
    await openPhoneSettings(page);
    // The strip above the sheet is what stays visible of the list.
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.elementFromPoint(4, 4)?.classList.contains("g-scrim"),
        ),
      )
      .toBe(true);
  });

  for (const { scheme, colour } of [
    { scheme: "light", colour: [242, 242, 247] },
    { scheme: "dark", colour: [28, 28, 30] },
  ] as const) {
    test(`phone Settings sheet is painted in the grouped colour (${scheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openPhoneSettings(page);
      await page.getByRole("button", { name: "Chat Defaults" }).click();
      // Under the last row, where only the background shows: inside the top
      // corner, on the left edge, and clear of the edge.
      for (const [x, y] of [
        [12, 23],
        [1, 500],
        [1, PHONE.height - 40],
        [8, PHONE.height - 40],
      ]) {
        await expect.poll(() => paintedPixel(page, x, y)).toEqual(colour);
      }
    });
  }

  test("row separators are a whole pixel tall on a 1x screen", async ({
    page,
  }) => {
    // WebKit can drop a .5px box altogether at this scale.
    const { row } = await openDefaultModel(page, { width: 1280, height: 800 });
    await expect(row).toBeVisible();
    const lines = await page
      .locator(".g-set .g-row + .g-row")
      .evaluateAll((rows) =>
        rows.map((node) => getComputedStyle(node, "::before").height),
      );
    expect(lines.length).toBeGreaterThan(0);
    expect([...new Set(lines)]).toEqual(["1px"]);
  });

  test("phone drag down asks before it closes Settings over input", async ({
    page,
  }) => {
    await openPhoneSettings(page);
    await page.getByTestId("custom-instructions-toggle").click();
    const field = page.getByTestId("custom-instructions-input");
    await typeInto(field, "Be brief.");
    // The Chats drawer under Settings is a dialog too.
    const dialog = page.locator(".g-set");
    const ask = page.getByRole("alertdialog", { name: "Discard Changes?" });
    const top = async () => Math.round((await dialog.boundingBox())!.y);
    const restingTop = await top();
    const dragDown = async () => {
      const grab = (await page.locator(".g-grab").boundingBox())!;
      const x = grab.x + grab.width / 2;
      await page.mouse.move(x, grab.y + 3);
      await page.mouse.down();
      for (let y = 0; y <= 700; y += 70) await page.mouse.move(x, grab.y + y);
      await page.mouse.up();
    };
    await dragDown();
    await expect(ask).toBeVisible();
    await expectBeside(ask, page.getByTestId("settings-back-button"));
    await ask.getByRole("button", { name: "Keep Editing" }).click();
    await expect.poll(top).toBe(restingTop);
    await expect(field).toHaveValue("Be brief.");
    await dragDown();
    await page.getByTestId("discard-settings-changes").click();
    await expect(dialog).toHaveCount(0);
  });

  test("wide Settings asks before close or a section switch drops input", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    const nav = page.getByRole("navigation", { name: "Settings" });
    const ask = page.getByRole("alertdialog", { name: "Discard Changes?" });
    const keep = () => ask.getByRole("button", { name: "Keep Editing" }).click();

    await nav.getByRole("button", { name: "Projects and Tags" }).click();
    await page.getByRole("button", { name: "New Tag" }).click();
    const name = page.getByRole("textbox", { name: "Tag name" });
    await typeInto(name, "Unsaved tag");

    // One Back control: the sheet's header, with Cancel and Save below.
    const back = page.getByRole("button", { name: /^Back/ });
    await expect(back).toHaveCount(1);
    const list = (await nav.boundingBox())!;
    expect((await back.boundingBox())!.x).toBeGreaterThanOrEqual(
      list.x + list.width,
    );
    const close = page.getByRole("button", { name: "Close" });
    const row = nav.getByRole("button", { name: "Chat Defaults" });
    // Each way to leave, and the control the question belongs beside.
    const leaves: Array<[string, () => Promise<unknown>, Locator]> = [
      ["header Back", () => back.click(), back],
      [
        "Cancel",
        () => page.getByTestId("settings-back-button").click(),
        page.getByTestId("settings-back-button"),
      ],
      ["Escape", () => page.keyboard.press("Escape"), back],
      ["browser Back", () => page.evaluate(() => window.history.back()), back],
      ["Close", () => close.click(), close],
      ["outside click", () => page.mouse.click(20, 400), back],
      ["another section", () => row.click(), row],
    ];
    for (const [way, leave, anchor] of leaves) {
      await leave();
      await expect(ask, way).toBeVisible();
      await expectBeside(ask, anchor, way);
      await keep();
      await expect(ask, way).toHaveCount(0);
      await expect(name, way).toHaveValue("Unsaved tag");
      await expect(name, way).toBeInViewport();
      // A refused close must not leave the window faded out.
      await expect(page.getByRole("dialog"), way).toHaveCSS("opacity", "1");
    }

    await nav.getByRole("button", { name: "Chat Defaults" }).click();
    await page.getByTestId("discard-settings-changes").click();
    await expect(page.getByTestId("defaults-tools-sign-in")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Chat Defaults", exact: true }),
    ).toBeVisible();
    await expect(back).toHaveCount(0);
    // The dropped page leaves no history entry behind: one Back closes.
    await page.evaluate(() => window.history.back());
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("wide Settings sections taller than the window scroll to the end", async ({
    page,
  }) => {
    // Short enough that Chat Defaults does not fit.
    await page.setViewportSize({ width: 1280, height: 500 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    for (let index = 1; index <= 14; index += 1) {
      const created = await page.request.post(`${BE_URL}/api/projects`, {
        data: { name: `Project ${index}` },
      });
      expect(created.ok()).toBe(true);
    }
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    const nav = page.getByRole("navigation", { name: "Settings" });
    const pane = page.locator('.g-pane[data-current="true"]');
    // A wheel, unlike scrollIntoView, cannot move a clipped box.
    const wheelToEnd = async () => {
      await pane.hover();
      await page.mouse.wheel(0, 4000);
    };

    await nav.getByRole("button", { name: "Chat Defaults" }).click();
    const last = page.getByRole("switch", { name: "JSON Output" });
    await expect(last).not.toBeInViewport();
    await wheelToEnd();
    await expect(last).toBeInViewport({ ratio: 1 });
    // The header's fade shows over the page and leaves the list's title alone.
    const fade = page.locator(".g-set .g-shedge");
    await expect(fade).toHaveCSS("opacity", "1");
    const list = (await nav.boundingBox())!;
    expect((await fade.boundingBox())!.x).toBeGreaterThanOrEqual(
      list.x + list.width,
    );

    await nav.getByRole("button", { name: "Projects and Tags" }).click();
    const newTag = page.getByRole("button", { name: "New Tag" });
    await expect(page.getByRole("button", { name: "Project 14" })).toBeAttached();
    await expect(newTag).not.toBeInViewport();
    await wheelToEnd();
    await expect(newTag).toBeInViewport({ ratio: 1 });
    // WebKit animates a wheel scroll, so wait for the end before noting it.
    await expect
      .poll(() =>
        pane.evaluate(
          (node) => node.scrollHeight - node.clientHeight - node.scrollTop,
        ),
      )
      .toBe(0);
    const scrolled = await pane.evaluate((node) => node.scrollTop);
    await newTag.click();
    await page.getByTestId("settings-back-button").first().click();
    await expect(newTag).toBeInViewport({ ratio: 1 });
    expect(await pane.evaluate((node) => node.scrollTop)).toBe(scrolled);
  });

  test("wide Custom Instructions keeps a draft until it is saved or discarded", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    const nav = page.getByRole("navigation", { name: "Settings" });
    await nav.getByRole("button", { name: "Custom Instructions" }).click();
    const field = page.getByTestId("custom-instructions-input");
    const save = page.getByTestId("custom-instructions-save");
    const ask = page.getByRole("alertdialog", { name: "Discard Changes?" });
    await expect(save).toBeDisabled();
    await field.fill("Be brief.");
    const close = page.getByRole("button", { name: "Close" });
    const leaves: Array<[string, () => Promise<unknown>]> = [
      ["Escape", () => page.keyboard.press("Escape")],
      ["browser Back", () => page.evaluate(() => window.history.back())],
      ["Close", () => close.click()],
    ];
    for (const [way, leave] of leaves) {
      await leave();
      await expect(ask, way).toBeVisible();
      await expectBeside(ask, close);
      await ask.getByRole("button", { name: "Keep Editing" }).click();
      await expect(ask, way).toHaveCount(0);
      await expect(page.getByRole("dialog"), way).toHaveCSS("opacity", "1");
    }
    await expect(field).toBeInViewport();
    await expect(field).toHaveValue("Be brief.");
    await save.click();
    await expect(save).toBeDisabled();
    await nav.getByRole("button", { name: "Chat Defaults" }).click();
    await expect(ask).toHaveCount(0);
    await nav.getByRole("button", { name: "Custom Instructions" }).click();
    await expect(field).toHaveValue("Be brief.");

    // Discarding on Close closes Settings and drops the draft.
    await field.fill("Changed.");
    await close.click();
    await page.getByTestId("discard-settings-changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await openSettings(page);
    await nav.getByRole("button", { name: "Custom Instructions" }).click();
    await expect(field).toHaveValue("Be brief.");
  });

  test("Escape closes only the Default Model menu, and an unavailable model cannot be picked", async ({
    page,
  }) => {
    await rewriteBootstrap(page, (body) => {
      for (const model of body.models) {
        if (model.id === "deepseek-v4-pro") model.available = false;
      }
    });
    await openMemberSettings(page);
    await openSection(page, "Chat Defaults");
    await page.getByRole("button", { name: /^Default Model/ }).click();
    const menu = page.getByRole("menu", { name: "Default Model" });
    await expect(
      menu.getByRole("menuitemradio", { name: /^V4\.1 Flash/ }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(menu.getByRole("menuitemradio", { name: /^V4 Pro/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(page.locator(".g-set")).toBeVisible();
  });

  for (const { screen, size } of [
    { screen: "a wide screen", size: { width: 1440, height: 900 } },
    { screen: "a phone", size: PHONE },
  ]) {
    test(`a click chooses the default model on ${screen}`, async ({ page }) => {
      await createAccount(page);
      const { row, menu } = await openDefaultModel(page, size);
      await row.click();
      const pro = menu.getByRole("menuitemradio", { name: /^V4 Pro/ });
      // Waits for the menu to stop moving before the point is read.
      await pro.click({ trial: true });
      const reachable = await pro.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const top = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        );
        return top === node || node.contains(top);
      });
      expect(reachable).toBe(true);
      await pro.click();
      await expect(menu).toHaveCount(0);
      await expect(row.locator(".g-v")).toHaveText("V4 Pro");
      await expect(page.locator(".g-set")).toBeVisible();
    });
  }

  test("default model options move with arrows, choose with Enter and are named by their text", async ({
    page,
  }) => {
    await createAccount(page);
    const { row, menu } = await openDefaultModel(page, {
      width: 1440,
      height: 900,
    });
    await row.press("Enter");
    const options = menu.getByRole("menuitemradio");
    await expect(options).toHaveCount(2);
    for (const option of await options.all()) {
      const text = (await option.innerText()).replace(/\s+/g, " ").trim();
      await expect(option).toHaveAccessibleName(text);
    }
    const flash = options.nth(0);
    const pro = options.nth(1);
    await expect(flash).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(pro).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(flash).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    await expect(row.locator(".g-v")).toHaveText("V4 Pro");
    await expect(page.locator(".g-set")).toBeVisible();
  });

  test("Delete Account is a page that stays locked until DELETE is typed", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openSection(page, "Privacy and Data");
    await page.getByTestId("delete-account-button").click();
    await expect(
      page.getByRole("heading", { name: "Delete account?" }),
    ).toBeVisible();
    const field = page.getByTestId("delete-account-confirm-input");
    const confirm = page.getByTestId("confirm-delete-account");
    await expect(confirm).toBeDisabled();
    await typeInto(field, "DELET");
    await expect(confirm).toBeDisabled();

    // The page starts empty again after Back, even with DELETE typed.
    await typeInto(field, "DELETE");
    await page.getByTestId("settings-back-button").click();
    await page.getByTestId("delete-account-button").click();
    await expect(field).toHaveValue("");
    await expect(confirm).toBeDisabled();

    await typeInto(field, "DELETE");
    const deleted = page.waitForRequest(
      (request) =>
        request.method() === "DELETE" && request.url().includes("/api/account"),
    );
    await confirm.click();
    await deleted;
  });

  test("a Top Chats row opens that chat", async ({ page }) => {
    await enableGlass(page);
    await createAccount(page);
    const created = await page.request.post(`${BE_URL}/api/conversations`, {
      data: { selectedTierId: "smart", isTemporary: false },
    });
    expect(created.ok()).toBe(true);
    const { id } = (await created.json()) as { id: string };
    await page.route(`${BE_URL}/api/account/spend**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ...spendPayload(30),
          byConversation: [
            {
              conversationId: id,
              title: "The costly one",
              costUsd: 0.4,
              messageCount: 2,
            },
          ],
        }),
      }),
    );
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openSection(page, "Usage and Spend");
    // A typed delete confirmation must not wait for the next visit.
    await openSection(page, "Privacy and Data");
    await page.getByTestId("delete-account-button").click();
    const field = page.getByTestId("delete-account-confirm-input");
    await typeInto(field, "DELETE");
    await openSection(page, "Usage and Spend");
    const opened = page.waitForRequest(`${BE_URL}/api/conversations/${id}`);
    await page.getByRole("button", { name: /The costly one/ }).click();
    await opened;
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await openSettings(page);
    await openSection(page, "Privacy and Data");
    await page.getByTestId("delete-account-button").click();
    await expect(field).toHaveValue("");
    await expect(page.getByTestId("confirm-delete-account")).toBeDisabled();
  });

  test("Projects and Tags rows count their chats", async ({ page }) => {
    await enableGlass(page);
    await createAccount(page);
    const project = await page.request.post(`${BE_URL}/api/projects`, {
      data: { name: "Stock" },
    });
    const { id: projectId } = (await project.json()) as { id: string };
    const chat = await page.request.post(`${BE_URL}/api/conversations`, {
      data: { selectedTierId: "smart", isTemporary: false },
    });
    const { id } = (await chat.json()) as { id: string };
    const moved = await page.request.patch(
      `${BE_URL}/api/conversations/${id}`,
      { data: { projectId } },
    );
    expect(moved.ok()).toBe(true);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openSection(page, "Projects and Tags");
    await expect(page.getByRole("button", { name: /^Stock/ })).toHaveText(
      "Stock1",
    );
  });

  test("usage placeholders are announced while spend loads", async ({
    page,
  }) => {
    await enableGlass(page);
    await createAccount(page);
    await page.route(`${BE_URL}/api/account/spend**`, () => undefined);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openSection(page, "Usage and Spend");
    // By role, so a status inside an aria-hidden block does not count.
    await expect(
      page.getByRole("status").filter({ hasText: "Loading usage" }),
    ).toHaveCount(1);
  });

  test("a phone window that grows wide shows its section once", async ({
    page,
  }) => {
    await openDefaultModel(page, PHONE);
    const rows = page.getByRole("button", { name: /^Default Model/ });
    await expect(rows).toHaveCount(1);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(
      page.getByRole("navigation", { name: "Settings" }),
    ).toBeVisible();
    await expect(page.locator(".g-set .g-pane")).toHaveCount(1);
    await expect(rows).toHaveCount(1);
  });

  test("Custom Amount Save waits for a change", async ({ page }) => {
    await openMemberSettings(page);
    await openSection(page, "Usage and Spend");
    await page.getByRole("button", { name: /^Monthly Budget/ }).click();
    await page.getByRole("menuitem", { name: "Custom Amount…" }).click();
    const save = page.getByTestId("budget-cap-save");
    await expect(save).toBeDisabled();
    await typeInto(page.getByTestId("budget-cap-input"), "7.50");
    await expect(save).toBeEnabled();
  });

  test.describe("with touch", () => {
    test.use({ hasTouch: true });

    test("phone: leaving the Default Model menu keeps Settings on Chat Defaults", async ({
      page,
    }) => {
      const { row, menu } = await openDefaultModel(page, PHONE);
      const back = page.locator('button[aria-label="Back to Settings"]');
      const stayed = async () => {
        await expect(menu).toHaveCount(0);
        await expect(page.locator(".g-set")).toBeVisible();
        await expect(
          page.getByRole("heading", { name: "Chat Defaults", exact: true }),
        ).toBeVisible();
        await expect(back).toBeVisible();
        await expect(row.locator(".g-v")).toHaveText("V4.1 Flash");
      };

      await row.click();
      await menu.getByRole("menuitemradio", { name: /^V4\.1 Flash/ }).click({
        trial: true,
      });
      const box = (await back.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      // The point is outside the menu, and something covers Back there.
      expect(
        await page.evaluate(
          (point) => {
            const node = document.elementFromPoint(point.x, point.y);
            return Boolean(
              node?.closest('[role="menu"], button[aria-label="Back to Settings"]'),
            );
          },
          { x, y },
        ),
      ).toBe(false);
      await page.mouse.click(x, y);
      await stayed();

      await row.click();
      await expect(menu).toBeVisible();
      await page.keyboard.press("Escape");
      await stayed();

      // A press on another control closes the menu without working it.
      const json = page.getByRole("switch", { name: "JSON Output" });
      const spot = (await json.boundingBox())!;
      await row.click();
      await menu.getByRole("menuitemradio", { name: /^V4\.1 Flash/ }).click({
        trial: true,
      });
      await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
      await stayed();
      await expect(json).toHaveAttribute("aria-checked", "false");

      // A finger opens a menu by another path, so tap Back and the switch too.
      for (const point of [
        { x, y },
        { x: spot.x + spot.width / 2, y: spot.y + spot.height / 2 },
      ]) {
        await row.tap();
        await menu.getByRole("menuitemradio", { name: /^V4\.1 Flash/ }).click({
          trial: true,
        });
        await page.touchscreen.tap(point.x, point.y);
        await stayed();
        await expect(json).toHaveAttribute("aria-checked", "false");
      }
    });
  });

  for (const { width, card } of [
    { width: 1280, card: 612 },
    { width: 820, card: 504 },
  ]) {
    test(`at ${width} the cards and the Save bar stay in the page column`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 720 });
      await openMemberSettings(page);
      await openSection(page, "Custom Instructions");
      const pane = page.locator('.g-pane[data-current="true"]');
      await expect
        .poll(async () => (await pane.locator(".g-card").boundingBox())?.width)
        .toBeCloseTo(card, -1);
      const list = (await page
        .getByRole("navigation", { name: "Settings" })
        .boundingBox())!;
      const bar = (await page.locator(".g-set .g-shf").boundingBox())!;
      expect(bar.x).toBeGreaterThanOrEqual(list.x + list.width);
      // The bar floats over the page, so the list runs to the window's edge.
      const window = (await page.locator(".g-set").boundingBox())!;
      expect(list.y + list.height).toBeCloseTo(window.y + window.height, -1);
      expect(bar.y + bar.height).toBeCloseTo(window.y + window.height, -1);
    });
  }

  test("at the largest text size a value goes under its label", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openMemberSettings(page);
    await page.locator(".g-account-ava").click();
    await page.evaluate(() => document.documentElement.classList.add("ax"));
    const row = page.locator('.g-pane[data-current="true"] .g-row', {
      hasText: "Email",
    });
    // Measured together, once the page has finished sliding in.
    await expect(async () => {
      const label = (await row.locator(".g-m").boundingBox())!;
      const value = (await row.locator(".g-v").boundingBox())!;
      expect(value.y).toBeGreaterThanOrEqual(label.y + label.height - 9);
      expect(value.x).toBeCloseTo(label.x, 0);
    }).toPass({ timeout: 5_000 });
  });

  test("Platform Status recovers from a failed load", async ({ page }) => {
    await openMemberSettings(page);
    let failing = true;
    await page.route(`${BE_URL}/api/status`, async (route) => {
      if (failing) await route.fulfill({ status: 500, body: "" });
      else await route.continue();
    });
    const failed = page.getByRole("alert").filter({
      hasText: "Couldn't Load Platform Status",
    });
    const ready = page.getByTestId("platform-status");

    await openSection(page, "Platform Status");
    await expect(failed).toBeVisible();
    failing = false;
    await failed.getByRole("button", { name: "Try Again" }).click();
    await expect(ready).toContainText("Updated ");
    await expect(ready.locator(".g-status-icon")).toBeVisible();

    failing = true;
    await openSection(page, "General");
    await openSection(page, "Platform Status");
    await expect(failed).toBeVisible();
    failing = false;
    await openSection(page, "General");
    await openSection(page, "Platform Status");
    await expect(ready).toBeVisible();
  });

  test("phone Platform Status asks again each time it is opened", async ({
    page,
  }) => {
    await openPhoneSettings(page);
    let failing = true;
    await page.route(`${BE_URL}/api/status`, async (route) => {
      if (failing) await route.fulfill({ status: 500, body: "" });
      else await route.fallback();
    });
    await page.getByRole("button", { name: "Platform Status" }).click();
    await expect(
      page.getByText("Couldn't Load Platform Status"),
    ).toBeVisible();
    await page.getByTestId("settings-back-button").click();
    failing = false;
    await page.getByRole("button", { name: "Platform Status" }).click();
    await expect(page.getByTestId("platform-status")).toBeVisible();
  });

  test("a failed save stays on its page and says so", async ({ page }) => {
    await openMemberSettings(page);
    let failing = true;
    await page.route(`${BE_URL}/api/projects**`, async (route) => {
      const method = route.request().method();
      if (failing && method !== "GET" && method !== "OPTIONS") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: "{}",
        });
      } else await route.continue();
    });
    await openSection(page, "Projects and Tags");
    await page.getByRole("button", { name: "New Project" }).click();
    const name = page.getByRole("textbox", { name: "Project name" });
    const save = page.getByRole("button", { name: "Save", exact: true });
    await typeInto(name, "Stock service");
    await save.click();
    await expect(page.getByTestId("toast-glass").locator(".g-toast")).toBeVisible();
    await expect(name).toHaveValue("Stock service");
    await expect(save).toBeEnabled();

    failing = false;
    await save.click();
    await page.getByRole("button", { name: "Stock service" }).click();
    await expect(
      page.getByRole("heading", { name: "Stock service" }),
    ).toBeVisible();

    failing = true;
    await page.getByRole("button", { name: "Rename Project" }).click();
    await expect(save).toBeDisabled();
    await typeInto(name, "Renamed");
    await save.click();
    await expect(save).toBeEnabled();
    await expect(name).toHaveValue("Renamed");

    await page.getByTestId("settings-back-button").first().click();
    await page.getByTestId("discard-settings-changes").click();

    await page.getByRole("button", { name: "Project Instructions" }).click();
    const instructions = page.getByTestId("project-instructions-input");
    await typeInto(instructions, "Use metric units.");
    await save.click();
    await expect(save).toBeEnabled();
    await expect(instructions).toHaveValue("Use metric units.");
    failing = false;
    await save.click();
    await expect(
      page.getByRole("button", { name: "Project Instructions" }),
    ).toContainText("On");
    failing = true;

    await page.getByRole("button", { name: "Delete Project" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete Project" })
      .click();
    await expect(page.getByTestId("project-settings-panel")).toBeVisible();

    let failTag = true;
    await page.route(`${BE_URL}/api/tags**`, async (route) => {
      if (failTag && route.request().method() === "POST") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: "{}",
        });
      } else await route.fallback();
    });
    await openSection(page, "Projects and Tags");
    await page.getByRole("button", { name: "New Tag" }).click();
    const tagName = page.getByRole("textbox", { name: "Tag name" });
    await typeInto(tagName, "urgent");
    await save.click();
    await expect(save).toBeEnabled();
    await expect(tagName).toHaveValue("urgent");
    failTag = false;
    await save.click();
    await expect(page.getByRole("button", { name: "urgent" })).toBeVisible();
  });

  test("a guest's usage page shows only the message count", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openSection(page, "Usage and Spend");
    const pane = page.locator('.g-pane[data-current="true"]');
    await expect(pane).toContainText(/Messages Used\s*[\d,]+ of [\d,]+/);
    await expect(pane).toContainText(/Guests get [\d,]+ messages a month\./);
    await expect(page.getByTestId("spend-analytics-panel")).toHaveCount(0);
    await expect(pane.getByRole("button")).toHaveCount(0);
  });

  for (const { off, label, hint } of [
    { off: "research", label: "Web Search", hint: "Sign in to use Web Search." },
    { off: "search", label: "Deep Research", hint: "Sign in to use Deep Research." },
  ]) {
    test(`with no ${off} the guest tools row names only ${label}`, async ({
      page,
    }) => {
      await rewriteBootstrap(page, (body) => {
        body.agenticEnabled = off !== "research";
        for (const tier of body.modelTiers) {
          tier.supportsWebSearch = off !== "search";
        }
      });
      await enableGlass(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await openSettings(page);
      await openChatDefaults(page);
      const row = page.getByTestId("defaults-tools-sign-in");
      await expect(row).toContainText(hint);
      await expect(row).not.toContainText("Web Search and Deep Research");
      await expect(page.getByRole("switch", { name: "Web Search" })).toHaveCount(
        off === "search" ? 1 : 0,
      );
      await expect(page.getByText("It turns off after you send.")).toBeVisible();
    });
  }

  test("with no search service the saved default is not described as on", async ({
    page,
  }) => {
    await rewriteBootstrap(page, (body) => {
      for (const tier of body.modelTiers) tier.supportsWebSearch = false;
    });
    await openMemberSettings(page);
    await openSection(page, "Chat Defaults");
    await expect(page.getByTestId("web-search-default")).toBeDisabled();
    await expect(page.getByText("Not available right now")).toBeVisible();
    await expect(page.getByText(/in every chat\./)).toHaveCount(0);
  });

  test("projects and tags changed in Settings reach the chat list", async ({
    page,
  }) => {
    await openMemberSettings(page);
    const held = await holdRequests(page, `${BE_URL}/api/projects`, "POST");
    await openSection(page, "Projects and Tags");
    const pane = page.locator('.g-pane[data-current="true"]');
    await page.getByRole("button", { name: "New Project" }).click();
    await typeInto(page.getByRole("textbox", { name: "Project name" }), "Stock");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => held.length).toBe(1);
    await held[0]!();
    await expect(pane.getByRole("button", { name: "Stock" })).toBeVisible();
    await page.getByRole("button", { name: "New Tag" }).click();
    await typeInto(page.getByRole("textbox", { name: "Tag name" }), "urgent");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(pane.getByRole("button", { name: "urgent" })).toBeVisible();

    const openFilter = async () => {
      await page.getByRole("button", { name: "Close" }).click();
      await page.getByRole("button", { name: "Filter chats" }).click();
    };
    await openFilter();
    await expect(page.getByTestId("sidebar-project")).toHaveText("Stock");
    await expect(page.getByTestId("sidebar-tag")).toHaveText("urgent");
    await page.keyboard.press("Escape");

    await openSettings(page);
    await openSection(page, "Projects and Tags");
    await pane.getByRole("button", { name: "Stock" }).click();
    await page.getByRole("button", { name: "Delete Project" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete Project" })
      .click();
    await expect(pane.getByRole("button", { name: "New Project" })).toBeVisible();
    await openFilter();
    await expect(page.getByTestId("sidebar-tag")).toHaveText("urgent");
    await expect(page.getByTestId("sidebar-project")).toHaveCount(0);
  });

  for (const { kind, rename } of [
    { kind: "Project", rename: "Rename Project" },
    { kind: "Tag", rename: "Rename" },
  ]) {
    test(`a ${kind.toLowerCase()} rename shows in the page's header and on the way back`, async ({
      page,
    }) => {
      await openMemberSettings(page);
      await openSection(page, "Projects and Tags");
      const pane = page.locator('.g-pane[data-current="true"]');
      const heading = (name: string) =>
        page.getByRole("heading", { name, exact: true });
      const save = page.getByRole("button", { name: "Save", exact: true });
      const name = page.getByRole("textbox", { name: `${kind} name` });
      await page.getByRole("button", { name: `New ${kind}` }).click();
      await typeInto(name, `Old ${kind}`);
      await save.click();
      await pane.getByRole("button", { name: `Old ${kind}` }).click();
      await expect(heading(`Old ${kind}`)).toBeVisible();
      await page.getByRole("button", { name: rename, exact: true }).click();
      await typeInto(name, `New ${kind}`);
      await save.click();
      await expect(heading(`New ${kind}`)).toBeVisible();
      await expect(heading(`Old ${kind}`)).toHaveCount(0);
      // Back from a page pushed over it is named for the new title too.
      await page.getByRole("button", { name: rename, exact: true }).click();
      await expect(
        page.getByRole("button", { name: `Back to New ${kind}` }),
      ).toBeVisible();
      await page.getByTestId("settings-back-button").first().click();
      await page.getByTestId("settings-back-button").first().click();
    });
  }

  test("a late key save leaves the page opened after it alone", async ({
    page,
  }) => {
    await openPhoneSettings(page, true);
    const held = await holdRequests(page, `${BE_URL}/api/account/byok`, "PUT");
    await page.getByTestId("byok-section-toggle").click();
    await page.getByTestId("byok-provider-deepseek").click();
    const field = page.getByLabel("API key", { exact: true });
    await typeInto(field, "sk-deepseek-slow-1234");
    await page.getByTestId("byok-key-save").click();
    await expect.poll(() => held.length).toBe(1);
    await page.getByTestId("settings-back-button").click();
    await page.getByTestId("discard-settings-changes").click();
    await page.getByTestId("byok-provider-anthropic").click();
    await typeInto(field, "sk-ant-still-typing");

    await held[0]!();
    await expect(page.getByTestId("toast-glass")).toContainText("Key saved");
    await expect(
      page.getByRole("heading", { name: "Anthropic Key" }),
    ).toBeVisible();
    await expect(field).toHaveValue("sk-ant-still-typing");
  });

  test("late project setting responses leave what the server holds", async ({
    page,
  }) => {
    await openMemberSettings(page);
    const created = await page.request.post(`${BE_URL}/api/projects`, {
      data: { name: "Stock" },
    });
    expect(created.ok()).toBe(true);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openSection(page, "Projects and Tags");
    const held = await holdRequests(page, `${BE_URL}/api/projects/*`, "PATCH");
    await page.getByRole("button", { name: "Stock" }).click();
    const panel = page.getByTestId("project-settings-panel");
    const keep = panel.getByRole("button", { name: /^Keep Chats/ });
    const model = panel.getByRole("button", { name: /^Default Model/ });
    const pick = async (row: Locator, name: RegExp) => {
      await row.click();
      await page.getByRole("menuitemradio", { name }).click();
    };

    await pick(keep, /^30 Days/);
    await pick(model, /^V4 Pro/);
    await expect.poll(() => held.length).toBe(2);
    await held[1]!();
    await held[0]!();
    await expect(keep).toContainText("30 Days");
    await expect(model).toContainText("V4 Pro");
    // One request for each change, not two.
    expect(held).toHaveLength(2);

    // Two changes to one setting, both refused: back to what was accepted.
    await pick(keep, /^90 Days/);
    await pick(keep, /^Inherit/);
    await expect.poll(() => held.length).toBe(4);
    await held[2]!(true);
    await held[3]!(true);
    await expect(keep).toContainText("30 Days");
    await expect(model).toContainText("V4 Pro");
  });

  test("project setting responses that arrive in reverse keep the newer value", async ({
    page,
  }) => {
    await openMemberSettings(page);
    const created = await page.request.post(`${BE_URL}/api/projects`, {
      data: { name: "Stock" },
    });
    expect(created.ok()).toBe(true);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openSection(page, "Projects and Tags");
    // The server answers in order; only the delivery to the page is held.
    const answers: Array<() => Promise<void>> = [];
    await page.route(`${BE_URL}/api/projects/*`, async (route) => {
      if (route.request().method() !== "PATCH") return route.fallback();
      const response = await route.fetch();
      answers.push(() => route.fulfill({ response }));
    });
    await page.getByRole("button", { name: "Stock" }).click();
    const keep = page
      .getByTestId("project-settings-panel")
      .getByRole("button", { name: /^Keep Chats/ });
    for (const [index, name] of [/^30 Days/, /^90 Days/].entries()) {
      await keep.click();
      await page.getByRole("menuitemradio", { name }).click();
      await expect.poll(() => answers.length).toBe(index + 1);
    }

    const newer = page.waitForResponse(
      (response) => response.request().method() === "PATCH",
    );
    await answers[1]!();
    await (await newer).finished();
    const older = page.waitForResponse(
      (response) => response.request().method() === "PATCH",
    );
    await answers[0]!();
    await (await older).finished();

    const stored = await page.request.get(`${BE_URL}/api/projects`);
    expect(JSON.stringify(await stored.json())).toContain('"retentionDays":90');
    await expect(keep).toContainText("90 Days");
  });

  test("Settings keeps projects and tags when their lists cannot be fetched", async ({
    page,
  }) => {
    await openMemberSettings(page);
    for (const [path, name] of [
      ["projects", "Stock"],
      ["tags", "urgent"],
    ]) {
      const created = await page.request.post(`${BE_URL}/api/${path}`, {
        data: { name },
      });
      expect(created.ok()).toBe(true);
      await page.route(`${BE_URL}/api/${path}`, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        await route.fulfill({ status: 500, body: "" });
      });
    }
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await openSettings(page);
    await openSection(page, "Projects and Tags");
    const pane = page.locator('.g-pane[data-current="true"]');
    await expect(pane.getByRole("button", { name: "Stock" })).toBeVisible();
    await expect(pane.getByRole("button", { name: "urgent" })).toBeVisible();
    await expect(pane.getByText("No projects yet")).toHaveCount(0);
  });

  test("the budget rows stay when spend cannot load", async ({ page }) => {
    await openMemberSettings(page);
    await page.route(`${BE_URL}/api/account/spend**`, (route) =>
      route.fulfill({ status: 500, body: "" }),
    );
    await openSection(page, "Usage and Spend");
    await expect(page.getByText("Couldn't Load Usage")).toBeVisible();
    await expect(page.getByText("Used This Month")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Monthly Budget/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Limit per Chat/ }),
    ).toBeVisible();
  });

  test("a key that cannot be used is not shown as in use", async ({ page }) => {
    await rewriteBootstrap(page, (body) => {
      body.account.byokEnabled = true;
      body.account.byokKeys = [
        {
          providerId: "deepseek",
          providerLabel: "DeepSeek",
          maskedKey: "sk-...1234",
          usable: false,
        },
      ];
    });
    await openMemberSettings(page);
    await openSection(page, "Your API Keys");
    const row = page.getByTestId("byok-provider-deepseek");
    await expect(row).toContainText("Not currently usable");
    await expect(row).not.toContainText("In use");
  });

  test("Everything says which day it counts from, and 90-day bars name their days", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-01-05T00:30:00Z"));
    await openMemberSettings(page);
    await page.route(`${BE_URL}/api/account/spend**`, async (route) => {
      const days = Number(
        new URL(route.request().url()).searchParams.get("days") ?? "30",
      );
      // Ends on 5 April, so a bar straddles two months.
      const daily = Array.from({ length: days }, (_, index) => ({
        date: new Date(Date.UTC(2026, 0, 30 + index)).toISOString().slice(0, 10),
        costUsd: 0.1,
        messageCount: 1,
      }));
      await route.fulfill({
        json: { ...spendPayload(days), daily },
      });
    });
    await openSection(page, "Usage and Spend");
    const panel = page.getByTestId("spend-analytics-panel");
    await expect(panel).toContainText("Since Dec 1");
    await expect(panel).toContainText("Every charge since December 1,");
    await page.getByTestId("spend-range-90").click();
    await expect(panel).toContainText("Since Oct 1");
    const first = page.getByRole("button", { name: "Jan 30–Feb 1, $0.30" });
    await first.click();
    await expect(panel).toContainText("Jan 30–Feb 1");
    await expect(
      page.getByRole("button", { name: "Feb 2–4, $0.30" }),
    ).toBeVisible();
    await page.getByTestId("spend-count-kept").click();
    await first.click();
    await expect(panel).toContainText("Last 90 days");
  });

  test("a custom amount has to be a plain decimal", async ({ page }) => {
    await openMemberSettings(page);
    await openSection(page, "Usage and Spend");
    await page.getByRole("button", { name: /^Monthly Budget/ }).click();
    await page.getByRole("menuitem", { name: "Custom Amount…" }).click();
    const field = page.getByTestId("budget-cap-input");
    const save = page.getByTestId("budget-cap-save");
    for (const value of ["0x10", "1e3", "-1", "Infinity"]) {
      await typeInto(field, value);
      await expect(save, value).toBeDisabled();
    }
    for (const value of ["7.50", ".5", "12"]) {
      await typeInto(field, value);
      await expect(save, value).toBeEnabled();
    }
  });
});

test.describe("glass settings on iOS Safari", () => {
  // No `beforeinstallprompt` there, so the row has to say where to tap.
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  });

  test("Add to Home Screen says how", async ({ page }) => {
    await openPhoneSettings(page);
    await page.getByRole("button", { name: "Add to Home Screen" }).click();
    await expect(page.getByTestId("toast-glass")).toContainText(
      "In Safari, tap Share, then Add to Home Screen.",
    );
  });
});
