import { expect, test, type Locator, type Page } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import { BE_URL, waitForBootstrap } from "./helpers";

async function box(locator: Locator) {
  const handle = await locator.boundingBox();
  expect(handle).not.toBeNull();
  return handle!;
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
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign in" }).click();
  await expect(page.locator('[data-glass-mount="auth-dialog-glass"]')).toBeAttached({
    timeout: 15_000,
  });
}

async function openSettingsTab(page: Page, testId: string): Promise<void> {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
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
    await body.getByTestId("memory-add-button").click();
    await body.getByTestId("memory-add-input").fill("I prefer metric units.");
    await body.getByTestId("memory-add-button").click();
    await expect(body.getByTestId("memory-list")).toContainText(
      "I prefer metric units.",
    );
    await body.getByTestId("memory-edit-button").click();
    await expect(body.getByTestId("memory-edit-input")).toBeVisible();
    await body.getByTestId("memory-delete-button").click();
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
    await body.getByTestId("template-add-title").fill("Standup");
    await body.getByTestId("template-add-body").fill("Summarise {{topic}}.");
    await body.getByTestId("template-add-button").click();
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
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await openSettingsTab(page, "open-activity-button");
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
});
