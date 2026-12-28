import { expect, test, type Locator, type Page } from "./coverage-fixture";

import {
  enableGlass,
  glassToolToggleIsOn,
  gotoWithGlass,
  hideNextDevOverlay,
} from "./glass-helpers";
import {
  BE_URL,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function openSettings(page: Page): Promise<void> {
  const openSidebar = page.locator('button[aria-label="Open sidebar"]:visible');
  if ((await openSidebar.count()) > 0) {
    await openSidebar.click();
  }
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(
    page.locator('[data-glass-mount="settings-dialog-glass"]'),
  ).toBeAttached();
  await expect(page.getByRole("dialog")).toBeVisible();
}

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
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await openSettings(page);
}

async function openSection(page: Page, name: string): Promise<void> {
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name })
    .click();
}

type Bootstrap = {
  agenticEnabled: boolean;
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

const PHONE = { width: 390, height: 844 };

async function openPhoneSettings(page: Page, signedIn = false): Promise<void> {
  await page.setViewportSize(PHONE);
  await hideNextDevOverlay(page);
  await enableGlass(page);
  await mockSpend(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  if (signedIn) {
    await signInAsNewAccount(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
  }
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
    await expect(page.getByRole("menuitem", { name: "Light" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Dark" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "System" })).toBeVisible();
    await page.getByRole("menuitem", { name: "Dark" }).click();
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
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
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
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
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

  test("phone header Save writes Custom Instructions, Custom Amount, and Project Instructions", async ({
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
    await page.getByLabel("Back to Settings").click();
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
    await page.setViewportSize({ width: 1280, height: 600 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    for (let index = 1; index <= 14; index += 1) {
      const created = await page.request.post(`${BE_URL}/api/projects`, {
        data: { name: `Project ${index}` },
      });
      expect(created.ok()).toBe(true);
    }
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
      for (const tier of body.modelTiers) {
        if (tier.id === "pro") tier.providerRouteStatus = "unavailable";
      }
    });
    await openMemberSettings(page);
    await openSection(page, "Chat Defaults");
    await page.getByRole("button", { name: /^Default Model/ }).click();
    const menu = page.getByRole("menu", { name: "Default Model" });
    await expect(menu.getByRole("menuitemradio", { name: /^Auto/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(menu.getByRole("menuitemradio", { name: /^Pro/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(page.locator(".g-set")).toBeVisible();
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
    await page.getByRole("button", { name: "Delete Project" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete Project" })
      .click();
    await expect(page.getByTestId("project-settings-panel")).toBeVisible();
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
});
