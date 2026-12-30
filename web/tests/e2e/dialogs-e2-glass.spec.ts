import { expect, test, type Locator, type Page } from "./coverage-fixture";

import {
  gotoWithGlass,
  hideNextDevOverlay,
  waitForGlassAreas,
} from "./glass-helpers";
import { BE_URL, createAccount, waitForBootstrap } from "./helpers";

async function box(locator: Locator) {
  const handle = await locator.boundingBox();
  expect(handle).not.toBeNull();
  return handle!;
}

// The placeholder painted over the backgrounds behind it, as WCAG measures it.
async function placeholderContrast(field: Locator): Promise<number> {
  return field.evaluate((node) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const paint = canvas.getContext("2d", { willReadFrequently: true })!;
    const fills: string[] = [];
    for (let e: Element | null = node; e; e = e.parentElement) {
      fills.unshift(getComputedStyle(e).backgroundColor);
    }
    const luminance = () => {
      const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, 1, 1);
    for (const fill of fills) {
      paint.fillStyle = fill;
      paint.fillRect(0, 0, 1, 1);
    }
    const behind = luminance();
    const style = getComputedStyle(node, "::placeholder");
    paint.fillStyle = style.color;
    paint.globalAlpha = Number(style.opacity);
    paint.fillRect(0, 0, 1, 1);
    const text = luminance();
    return (Math.max(text, behind) + 0.05) / (Math.min(text, behind) + 0.05);
  });
}

async function expectOnScreen(page: Page, locator: Locator): Promise<void> {
  await expect(locator).toBeVisible();
  const bounds = await box(locator);
  const view = page.viewportSize();
  expect(view).not.toBeNull();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(view!.width + 1);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(view!.height + 1);
}

async function openSignIn(page: Page): Promise<void> {
  await waitForGlassAreas(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign in" }).click();
  await expect(page.locator('[data-glass-mount="auth-dialog-glass"]')).toBeAttached({
    timeout: 15_000,
  });
}

async function openSettingsTab(
  page: Page,
  testId: string,
  // Guests land on General, accounts on Account.
  landing = /^(Settings|General)$/,
): Promise<void> {
  await waitForGlassAreas(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  // The glass sheet names itself after the section on screen.
  await expect(page.getByRole("dialog", { name: landing })).toBeVisible();
  await page.getByTestId(testId).click();
}

async function mintConversation(page: Page): Promise<string> {
  await page.request.get(`${BE_URL}/api/bootstrap`);
  const created = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedTierId: "smart", isTemporary: false },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  return id;
}

async function openShare(page: Page): Promise<void> {
  await waitForGlassAreas(page);
  const view = page.viewportSize();
  const phone = view !== null && (view.width < 768 || view.height < 480);
  if (phone) {
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitem", { name: "Share chat" }).click();
    return;
  }
  const shareButton = page.getByRole("button", { name: "Share chat" });
  await expect(shareButton).toBeVisible();
  await shareButton.click();
}

test.describe("E2 glass dialogs", () => {
  test("guest sign-in shows Account, the guest line, and password manager fields", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSignIn(page);

    const title = page.getByRole("heading", { name: "Account" });
    await expectOnScreen(page, title);
    await expect(page.getByTestId("guest-sign-in-copy")).toHaveText(
      "Sign in to use Web Search and Deep Research.",
    );
    await expect(page.getByRole("radio", { name: "Sign In" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Create Account" })).toBeVisible();

    const email = page.getByLabel("Email");
    const password = page.getByLabel("Password");
    await expect(email).toHaveAttribute("autocomplete", "email");
    await expect(email).toHaveAttribute("name", "email");
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await expect(password).toHaveAttribute("name", "password");
    await expect(page.getByRole("button", { name: "Show entered text" })).toBeVisible();
    await expectOnScreen(page, page.getByRole("button", { name: "Sign In" }));
  });

  test("sign-in warns that guest chats will be deleted", async ({ page }) => {
    const convoId = await mintConversation(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await expect(page.locator(`[data-conversation-id="${convoId}"]`)).toBeVisible();
    await openSignIn(page);
    await expect(page.getByTestId("guest-chats-deleted")).toHaveText(
      "Chats you started as a guest will be deleted. To keep them, create an account.",
    );
    await page.getByRole("radio", { name: "Create Account" }).click();
    await expect(page.getByTestId("guest-chats-deleted")).toHaveCount(0);
    await expect(page.getByLabel("Password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
  });

  test("share creates, copies, previews and removes a link", async ({
    page,
    context,
    browserName,
  }) => {
    if (browserName === "chromium") {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    }
    const convoId = await mintConversation(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.locator(`[data-conversation-id="${convoId}"]`).getByTestId("sidebar-conversation-link").click();

    await openShare(page);

    await expect(page.locator('[data-glass-mount="share-dialog-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    await expect(
      page.getByRole("heading", { name: "Share Chat" }).first(),
    ).toBeVisible();
    const shareButton = page.getByRole("button", { name: "Share chat" });
    const sharePopover = page.locator('[data-slot="popover-content"]').filter({
      has: page.getByRole("heading", { name: "Share Chat" }),
    });
    await expect(sharePopover.locator("xpath=..")).toHaveCSS("opacity", "1");
    if (await shareButton.isVisible()) {
      const buttonBox = await box(shareButton);
      const popoverBox = await box(sharePopover);
      expect(popoverBox.y).toBeGreaterThanOrEqual(buttonBox.y + buttonBox.height - 1);
      expect(Math.abs(popoverBox.x + popoverBox.width - (buttonBox.x + buttonBox.width))).toBeLessThan(24);
    }
    await page.getByTestId("share-create-link").click();
    const link = page.getByLabel("Public share link");
    await expect(link).toBeVisible();
    await expectOnScreen(page, link);
    await page.getByRole("button", { name: "Copy Link" }).click();
    if (browserName === "chromium") {
      await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Preview Shared Page" })).toBeVisible();
    await page.getByTestId("share-remove-link").click();
    await expect(page.getByTestId("share-revoke-cancel")).toBeVisible();
    await page.getByTestId("share-revoke-confirm").click();
    await expect(page.getByTestId("share-create-link")).toBeVisible();
  });

  test("memory lists facts and saves one from the add page", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-memory-button");
    const body = page.getByTestId("memory-dialog");
    await expect(body).toBeVisible();
    await expect(page.locator('[data-glass-mount="memory-dialog-glass"]')).toBeAttached();
    await body.getByTestId("memory-enabled-switch").click();
    await page.getByTestId("memory-add-button").click();
    await page.getByTestId("memory-add-input").click();
    await page.getByTestId("memory-add-input").fill("I prefer metric units.");
    await page.getByTestId("memory-add-button").click();
    await expect(body.getByTestId("memory-list")).toContainText(
      "I prefer metric units.",
    );
    await body.getByTestId("memory-edit-button").click();
    await expect(page.getByTestId("memory-edit-input")).toBeVisible();
    await page.getByTestId("memory-delete-button").click();
    await expect(page.getByTestId("memory-delete-confirm")).toBeVisible();
    await page.getByTestId("memory-delete-confirm").click();
    await expect(body.getByText("Nothing Saved")).toBeVisible();
  });

  test("templates add and list a prompt", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-templates-button");
    const body = page.getByTestId("template-dialog");
    await expect(body).toBeVisible();
    await page.getByRole("button", { name: "Add a template" }).click();
    await page.getByTestId("template-add-title").click();
    await page.getByTestId("template-add-title").fill("Standup");
    await page.getByTestId("template-add-body").fill("Summarise {{topic}}.");
    await page.getByTestId("template-add-button").click();
    await expect(body.getByTestId("template-list")).toContainText("Standup");
  });

  test("shortcuts rebind without a customize step", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-shortcuts-button");
    await expect(page.locator('[data-glass-mount="shortcuts-dialog-glass"]')).toBeAttached();
    await expect(page.getByTestId("shortcuts-customize-toggle")).toHaveCount(0);
    const rebind = page.getByTestId("shortcut-rebind-toggle-sidebar");
    await expect(rebind).toBeVisible();
    await rebind.click();
    await expect(rebind).toContainText("Press keys");
    await page.keyboard.press("Escape");
    await expect(rebind).not.toContainText("Press keys");
  });

  test("activity and models keep their current ids", async ({ page }) => {
    // Change Model needs a second model to change to, which a guest lacks.
    await createAccount(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-activity-button", /^Account$/);
    await expect(page.getByTestId("activity-dialog")).toBeVisible();
    await expect(page.getByTestId("activity-switch-route")).toBeVisible();
    await page.getByTestId("open-model-directory-button").click();
    await expect(page.getByTestId("model-directory-dialog")).toBeVisible();
    await expect(page.getByTestId("directory-provider").first()).toBeVisible();
  });

  test("share on a phone is a sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const convoId = await mintConversation(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await page.locator(`[data-conversation-id="${convoId}"]`).getByTestId("sidebar-conversation-link").click();

    await openShare(page);

    await expect(page.locator('[data-glass-mount="share-dialog-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    await expect(page.getByRole("dialog", { name: "Share Chat" })).toBeVisible();
    await expect(page.getByTestId("share-create-link")).toBeVisible();
  });

  test("a late Account glass chunk keeps the typed email", async ({ page }) => {
    let releaseChunk: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      releaseChunk = resolve;
    });
    await page.route("**/*", async (route) => {
      // Only the script: the dev server waits on the chunk's stylesheet.
      if (
        route.request().resourceType() === "script" &&
        route.request().url().includes("auth-dialog-glass")
      ) {
        await held;
      }
      await route.continue();
    });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.locator('[data-glass-mount="auth-dialog-glass"]')).toHaveCount(
      0,
    );
    await page.getByLabel("Email").fill("late@example.com");
    const chunkArrived = page.waitForResponse((response) =>
      response.url().includes("auth-dialog-glass"),
    );
    releaseChunk();
    await chunkArrived;
    await expect(page.getByLabel("Email")).toHaveValue("late@example.com");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.locator('[data-glass-mount="auth-dialog-glass"]')).toHaveCount(
      0,
    );
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await openSignIn(page);
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
  });

  test("dirty Account Escape keeps the dialog and Keep Editing restores it", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSignIn(page);
    await page.getByLabel("Email").fill("keep@example.com");
    await page.keyboard.press("Escape");

    const account = page.locator('[data-slot="dialog-content"].e2-auth');
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
    await expect(account).toBeVisible();
    await expect(account).toHaveCSS("opacity", "1");
    const discard = page.getByRole("alertdialog", { name: "Discard Changes?" });
    await expect(discard).toBeVisible();
    const discardBox = await box(discard);
    expect(discardBox.x).toBeGreaterThan(40);
    expect(discardBox.y).toBeGreaterThan(40);

    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(discard).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
    await expect(account).toHaveCSS("opacity", "1");
    await expect(page.getByLabel("Email")).toHaveValue("keep@example.com");

    await page.keyboard.press("Escape");
    await expect(discard).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(discard).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue("keep@example.com");
  });

  test("wide Share keeps Tab inside the popover", async ({ page }) => {
    const convoId = await mintConversation(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.locator(`[data-conversation-id="${convoId}"]`).getByTestId("sidebar-conversation-link").click();
    await openShare(page);
    const popover = page.locator('[data-slot="popover-content"]').filter({
      has: page.getByRole("heading", { name: "Share Chat" }),
    });
    await expect(popover).toBeVisible();
    for (let step = 0; step < 8; step += 1) {
      await page.keyboard.press("Tab");
      const inside = await popover.evaluate(
        (node) => node.contains(document.activeElement),
      );
      expect(inside).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Share chat" })).toBeFocused();
  });

  test("phone Shared Page Escape returns to Share Chat", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const convoId = await mintConversation(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await page.locator(`[data-conversation-id="${convoId}"]`).getByTestId("sidebar-conversation-link").click();
    await openShare(page);
    await expect(page.locator('[data-glass-mount="share-dialog-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    await page.getByTestId("share-create-link").click();
    await expect(page.getByLabel("Public share link")).toBeVisible();
    await page.getByRole("button", { name: "Preview Shared Page" }).click();
    const preview = page.getByTestId("share-preview");
    await expect(preview.getByTestId("public-conversation-title")).toBeInViewport();
    await expect(
      preview.getByRole("button", { name: "Start Your Own Chat" }),
    ).toBeInViewport();
    // The public page's own header, with its link home, stays out.
    await expect(preview.getByRole("link")).toHaveCount(0);
    await expect(preview.getByText("Read-only", { exact: true })).toBeVisible();
    await expect(preview.getByText(/can make mistakes/)).toHaveCount(0);
    await expect(preview.getByTestId("public-conversation-title")).toHaveCSS(
      "font-size",
      "22px",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Share Chat" })).toBeVisible();
    await expect(page.getByLabel("Public share link")).toBeVisible();
    await expect(preview).toHaveCount(0);
  });

  test("Use Memory off still shows Add a fact and saved facts", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-memory-button");
    const body = page.getByTestId("memory-dialog");
    await expect(page.getByTestId("memory-add-button")).toBeVisible();
    await body.getByTestId("memory-enabled-switch").click();
    await page.getByTestId("memory-add-button").click();
    await page.getByTestId("memory-add-input").click();
    await page.getByTestId("memory-add-input").fill("I prefer metric units.");
    await page.getByTestId("memory-add-button").click();
    await expect(body.getByTestId("memory-list")).toContainText(
      "I prefer metric units.",
    );
    await body.getByTestId("memory-enabled-switch").click();
    await expect(body.getByTestId("memory-enabled-switch")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    // In a page stack the add button is in the sheet header, outside the body.
    await expect(page.getByTestId("memory-add-button")).toBeEnabled();
    await expect(body.getByTestId("memory-fact")).toContainText(
      "I prefer metric units.",
    );
  });

  test("a failed Remove Link keeps the confirm open", async ({ page }) => {
    const convoId = await mintConversation(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.locator(`[data-conversation-id="${convoId}"]`).getByTestId("sidebar-conversation-link").click();
    await openShare(page);
    await page.getByTestId("share-create-link").click();
    await expect(page.getByLabel("Public share link")).toBeVisible();
    await page.route("**/api/conversations/*/share", async (route) => {
      if (route.request().method() === "DELETE") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ title: "Server error" }),
        });
        return;
      }
      await route.continue();
    });
    await page.getByTestId("share-remove-link").click();
    await page.getByTestId("share-revoke-confirm").click();
    const revokeConfirm = page.getByRole("alertdialog", {
      name: "Remove share link?",
    });
    await expect(revokeConfirm).toBeVisible();
    await expect(revokeConfirm.getByRole("alert")).toBeVisible();
    await expect(page.getByLabel("Public share link")).toBeVisible();
  });

  test("a failed Delete Fact keeps the confirm open", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-memory-button");
    const body = page.getByTestId("memory-dialog");
    await body.getByTestId("memory-enabled-switch").click();
    await page.getByTestId("memory-add-button").click();
    await page.getByTestId("memory-add-input").click();
    await page.getByTestId("memory-add-input").fill("I prefer metric units.");
    await page.getByTestId("memory-add-button").click();
    await body.getByTestId("memory-edit-button").click();
    await page.route("**/api/account/memory/*", async (route) => {
      if (route.request().method() === "DELETE") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ title: "Server error" }),
        });
        return;
      }
      await route.continue();
    });
    await page.getByTestId("memory-delete-button").click();
    await page.getByTestId("memory-delete-confirm").click();
    const deleteConfirm = page.getByRole("alertdialog", {
      name: "Delete this fact?",
    });
    await expect(deleteConfirm).toBeVisible();
    await expect(deleteConfirm.getByRole("alert")).toHaveText(
      "Couldn't delete that fact. Please try again.",
    );
    await expect(page.getByTestId("memory-edit-input")).toBeVisible();
  });

  test("a delete that fails after Back asks nothing about another fact", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-memory-button");
    const body = page.getByTestId("memory-dialog");
    for (const fact of ["Keep me.", "Delete me."]) {
      await page.getByTestId("memory-add-button").click();
      await page.getByTestId("memory-add-input").click();
      await page.getByTestId("memory-add-input").fill(fact);
      await page.getByTestId("memory-add-button").click();
      await expect(body.getByTestId("memory-list")).toContainText(fact);
    }
    let fail: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      fail = resolve;
    });
    await page.route("**/api/account/memory/*", async (route) => {
      if (route.request().method() !== "DELETE") {
        await route.continue();
        return;
      }
      await held;
      await route.fulfill({ status: 500, body: "{}" });
    });
    await body.getByRole("button", { name: "Delete me." }).click();
    await page.getByTestId("memory-delete-button").click();
    await page.getByTestId("memory-delete-confirm").click();
    await page.getByTestId("memory-edit-cancel").click();
    const answered = page.waitForResponse(
      (response) => response.request().method() === "DELETE",
    );
    fail();
    await answered;
    await expect(body.getByRole("alert")).toHaveText(
      "Couldn't delete that fact. Please try again.",
    );
    await body.getByRole("button", { name: "Keep me." }).click();
    await expect(page.getByTestId("memory-edit-input")).toHaveValue("Keep me.");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });

  test("a failed Delete Template keeps the confirm open", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-templates-button");
    const body = page.getByTestId("template-dialog");
    await page.getByRole("button", { name: "Add a template" }).click();
    await page.getByTestId("template-add-title").click();
    await page.getByTestId("template-add-title").fill("Standup");
    await page.getByTestId("template-add-body").fill("Summarise {{topic}}.");
    await page.getByTestId("template-add-button").click();
    await body.getByTestId("template-edit-button").click();
    await page.route("**/api/account/prompt-templates/*", async (route) => {
      if (route.request().method() === "DELETE") {
        await route.fulfill({ status: 500, body: "{}" });
        return;
      }
      await route.continue();
    });
    await page.getByTestId("template-delete-button").click();
    await page.getByTestId("template-delete-confirm").click();
    await expect(
      page
        .getByRole("alertdialog", { name: 'Delete "Standup"?' })
        .getByRole("alert"),
    ).toHaveText("Couldn't delete that template. Please try again.");
  });

  for (const [leave, motion] of [
    ["scrim", "no-preference"],
    ["scrim", "reduce"],
    ["browser Back", "no-preference"],
  ] as const) {
    test(`Keep Editing after ${leave} returns focus to the field (${motion})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await openSignIn(page);
      const email = page.getByLabel("Email");
      await email.fill("keep@example.com");
      const entries = await page.evaluate(() => window.history.length);
      const discard = page.getByRole("alertdialog", { name: "Discard Changes?" });
      for (let round = 0; round < 3; round += 1) {
        if (leave === "scrim") await page.mouse.click(20, 400);
        else await page.evaluate(() => window.history.back());
        await expect(discard).toBeVisible();
        await page.getByRole("button", { name: "Keep Editing" }).click();
        await expect(discard).toHaveCount(0);
        await expect(email).toBeFocused();
      }
      await expect(page.locator('[data-slot="dialog-content"].e2-auth')).toHaveCSS(
        "opacity",
        "1",
      );
      expect(await page.evaluate(() => window.history.length)).toBe(entries);
    });
  }

  for (const motion of ["no-preference", "reduce"] as const) {
    test(`a swipe down on a filled Account springs back (${motion})`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await page.getByRole("button", { name: "Open sidebar" }).click();
      await openSignIn(page);
      const email = page.getByLabel("Email");
      await email.fill("keep@example.com");
      const title = page.getByRole("heading", { name: "Account" });
      // Wait for the sheet to arrive before taking hold of it.
      await expect.poll(async () => (await box(title)).y).toBeLessThan(80);
      const start = await box(title);
      await page.mouse.move(195, start.y + start.height / 2);
      await page.mouse.down();
      await page.mouse.move(195, 800, { steps: 8 });
      await page.mouse.up();
      const discard = page.getByRole("alertdialog", { name: "Discard Changes?" });
      await expect(discard).toBeVisible();
      await expect.poll(async () => (await box(title)).y).toBeLessThan(80);
      await page.getByRole("button", { name: "Keep Editing" }).click();
      await expectOnScreen(page, email);
      await expect(email).toHaveValue("keep@example.com");
      await expect(email).toBeFocused();
      await expect.poll(async () => (await box(title)).y).toBeLessThan(80);
    });
  }

  for (const page_ of [
    {
      name: "memory",
      tab: "open-memory-button",
      add: "Add a fact",
      input: "memory-add-input",
      back: "memory-edit-cancel",
    },
    {
      name: "template",
      tab: "open-templates-button",
      add: "Add a template",
      input: "template-add-body",
      back: "template-edit-cancel",
    },
  ]) {
    test(`Back asks before dropping an unsaved ${page_.name}`, async ({
      page,
    }) => {
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await openSettingsTab(page, page_.tab);
      await page.getByRole("button", { name: page_.add }).click();
      const input = page.getByTestId(page_.input);
      // A pushed page is inert while it slides in; a press waits for it.
      await input.click();
      await input.fill("Not saved yet.");
      await page.getByTestId(page_.back).click();
      const discard = page.getByRole("alertdialog", { name: "Discard Changes?" });
      await expect(discard).toBeVisible();
      await page.getByRole("button", { name: "Keep Editing" }).click();
      await expect(input).toHaveValue("Not saved yet.");
      await expect(input).toBeFocused();
      await page.getByTestId(page_.back).click();
      await page.getByRole("button", { name: "Discard Changes" }).click();
      await expect(page.getByRole("button", { name: page_.add })).toBeVisible();
      await expect(input).toHaveCount(0);
    });
  }

  test("a long memory list scrolls and keeps Use Memory", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    // Answered here: writing twenty facts would spend the memory rate limit,
    // which every test shares.
    await page.route("**/api/account/memory", async (route) => {
      await route.fulfill({
        json: Array.from({ length: 20 }, (_, n) => ({
          id: `fact-${n}`,
          content: `Fact number ${n + 1}.`,
          source: "manual",
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        })),
      });
    });
    await openSettingsTab(page, "open-memory-button");
    const body = page.getByTestId("memory-dialog");
    await expect(body.getByTestId("memory-fact")).toHaveCount(20);
    const toggle = body.getByTestId("memory-enabled-switch");
    expect((await box(toggle.locator(".."))).height).toBeGreaterThanOrEqual(42);
    const last = body.getByTestId("memory-fact").last();
    await expect(last).not.toBeInViewport();
    await body.hover();
    await page.mouse.wheel(0, 4000);
    await expect(last).toBeInViewport({ ratio: 1 });
  });

  test("dialog rows keep the card style, not the chat list's", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await openSettingsTab(page, "open-shortcuts-button");
    const row = page.getByRole("listitem").filter({ hasText: "Command palette" });
    await expect(row).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(row).toHaveCSS("min-height", "52px");
    await expect(row).toHaveCSS("padding-left", "16px");
    await expect(row).toHaveCSS("padding-right", "16px");
    // Nor do the chat list's one-line titles: a long name in a card row wraps.
    const wrap = await row.evaluate((node) => {
      const name = document.createElement("span");
      name.className = "t-bd";
      node.append(name);
      const value = getComputedStyle(name).whiteSpace;
      name.remove();
      return value;
    });
    expect(wrap).toBe("normal");
  });

  for (const view of [
    { name: "shortcuts", tab: "open-shortcuts-button", value: ".e2-cap" },
    { name: "models", tab: "open-model-directory-button", value: ".e2-row-value" },
  ]) {
    test(`AX5 ${view.name} puts the ${view.value} below the name`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/?glass=1&text=AX5");
      await waitForBootstrap(page);
      await page.getByRole("button", { name: "Open sidebar" }).click();
      await openSettingsTab(page, view.tab);
      const rows = page.locator(`.e2-body .g-row:has(${view.value})`);
      await expect(rows.first()).toBeVisible();
      const bad = await rows.evaluateAll(
        (nodes, selector) =>
          nodes.filter((row) => {
            const name = row.querySelector(".e2-row-main")!.getBoundingClientRect();
            const value = row.querySelector<HTMLElement>(selector)!;
            const at = value.getBoundingClientRect();
            return (
              at.top < name.bottom - 1 ||
              Math.abs(at.left - name.left) > 1 ||
              at.right > row.getBoundingClientRect().right ||
              value.scrollWidth > value.clientWidth + 1
            );
          }).length,
        view.value,
      );
      expect(bad).toBe(0);
    });
  }

  test("phone Activity puts a short time under the event", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/account/activity*", async (route) => {
      await route.fulfill({
        json: [
          {
            id: "e1",
            eventType: "data_exported",
            details: {},
            createdAt: "2026-12-15T12:00:00Z",
          },
        ],
      });
    });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await openSettingsTab(page, "open-activity-button");
    const event = page.getByTestId("activity-event");
    const time = event.locator("time");
    await expect(time).toHaveText(/^15 Dec, \d{2}:\d{2}$/);
    await expect(event.getByText("Data Exported")).toBeVisible();
    // Both boxes in one reading: the page may still be sliding in.
    const offset = await time.evaluate((node) => {
      const at = node.getBoundingClientRect();
      const name = node.parentElement!.getBoundingClientRect();
      return { x: at.x - name.x, y: at.y - name.y };
    });
    expect(offset.x).toBeCloseTo(0, 0);
    expect(offset.y).toBeGreaterThan(10);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`field placeholders are readable (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await openSignIn(page);
      expect(await placeholderContrast(page.getByLabel("Email"))).toBeGreaterThanOrEqual(4.5);
    });
  }

  test("Share stays open while its link is being removed", async ({ page }) => {
    const convoId = await mintConversation(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page
      .locator(`[data-conversation-id="${convoId}"]`)
      .getByTestId("sidebar-conversation-link")
      .click();
    await openShare(page);
    await page.getByTestId("share-create-link").click();
    await expect(page.getByLabel("Public share link")).toBeVisible();
    let fail: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      fail = resolve;
    });
    await page.route("**/api/conversations/*/share", async (route) => {
      if (route.request().method() !== "DELETE") {
        await route.continue();
        return;
      }
      await held;
      await route.fulfill({ status: 500, body: "{}" });
    });
    await page.getByTestId("share-remove-link").click();
    await page.getByTestId("share-revoke-confirm").click();
    const confirm = page.getByRole("alertdialog", { name: "Remove share link?" });
    await expect(confirm).toHaveCount(0);
    await expect(page.getByTestId("share-remove-link")).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.mouse.click(400, 400);
    fail();
    await expect(confirm.getByRole("alert")).toBeVisible();
    await expect(page.getByLabel("Public share link")).toBeVisible();
  });

  test("Back waits for a save that is already on its way", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-memory-button");
    await page.getByTestId("memory-add-button").click();
    const input = page.getByTestId("memory-add-input");
    await input.click();
    await input.fill("Saved while leaving.");
    let answer: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route("**/api/account/memory", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    const sent = page.waitForRequest(
      (request) => request.method() === "POST" && /memory$/.test(request.url()),
    );
    await page.getByTestId("memory-add-button").click();
    await sent;
    await page.getByTestId("memory-edit-cancel").click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(input).toHaveValue("Saved while leaving.");
    answer();
    await expect(page.getByTestId("memory-list")).toContainText(
      "Saved while leaving.",
    );
  });

  test("high contrast keeps card rows apart", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await page.route("**/api/account/memory", async (route) => {
      await route.fulfill({
        json: ["One.", "Two."].map((content, n) => ({
          id: `fact-${n}`,
          content,
          source: "manual",
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        })),
      });
    });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const line = (row: Locator) =>
      row.evaluate((node) => {
        const ink = document.createElement("i");
        ink.style.color = "CanvasText";
        document.body.append(ink);
        const style = getComputedStyle(node, "::before");
        const same = style.backgroundColor === getComputedStyle(ink).color;
        ink.remove();
        return { height: style.height, inCanvasText: same };
      });
    const drawn = { height: "1px", inCanvasText: true };
    await openSettingsTab(page, "open-memory-button");
    expect(await line(page.getByTestId("memory-edit-button").nth(1))).toEqual(drawn);
    await page.getByTestId("open-shortcuts-button").click();
    const second = page.getByRole("listitem").filter({ hasText: "Show all shortcuts" });
    expect(await line(second)).toEqual(drawn);
  });

  test("a tap on the new Account sheet does not reach the closing menu", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign in" }).click();
    // Read in the frame the sheet arrives, while the faded menu is still there.
    const arrival = await page.waitForFunction(
      () => {
        const sheet = document.querySelector<HTMLElement>(".e2-auth");
        if (!sheet?.style.top || sheet.getBoundingClientRect().top > 30) return null;
        const menu = '[data-slot="menu-content"]';
        return {
          menuMounted: document.querySelector(menu) !== null,
          menuTakesThePress:
            document.elementFromPoint(195, 120)?.closest(menu) != null,
        };
      },
      undefined,
      { polling: "raf" },
    );
    await page.mouse.click(195, 120);
    expect(await arrival.jsonValue()).toEqual({
      menuMounted: true,
      menuTakesThePress: false,
    });
    // Time for a menu item to have opened its dialog.
    await page.waitForTimeout(1500);
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  });

  test("a closing popover sheet takes no presses", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // `next dev` parks its indicator over the phone's + button.
    await hideNextDevOverlay(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId("composer-templates").click();
    await expect(page.getByTestId("template-picker")).toBeVisible();
    const closing = page.waitForFunction(
      () => {
        const popup = document.querySelector(
          '[data-slot="popover-content"][data-closed]',
        );
        if (!popup) return null;
        return [popup, ...popup.querySelectorAll("*")].every(
          (node) => getComputedStyle(node).pointerEvents === "none",
        )
          ? "none"
          : "taking presses";
      },
      undefined,
      { polling: "raf" },
    );
    await page.keyboard.press("Escape");
    expect(await (await closing).jsonValue()).toBe("none");
  });
});

