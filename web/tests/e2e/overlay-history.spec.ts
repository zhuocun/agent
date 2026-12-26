// Overlay history (UI-MOBILE-7 / C14).
//
// Back must close the topmost sheet, dialog or drawer and stay on the chat.
// These assertions fail on the pre-fix tree: only the drawer pushed a history
// entry, so Back over Settings, a confirm, or the command palette left the
// page.

import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

const MOBILE = { width: 390, height: 844 };

async function seedConversation(
  page: Page,
  title: string,
): Promise<string> {
  await page.request.get(`${BE_URL}/api/bootstrap`);
  const created = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedTierId: "smart", isTemporary: false },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  const patched = await page.request.patch(`${BE_URL}/api/conversations/${id}`, {
    data: { title },
  });
  expect(patched.status()).toBe(200);
  return id;
}

async function openMobileDrawer(page: Page): Promise<void> {
  await page.locator('button[aria-label="Open sidebar"]:visible').click();
  await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();
}

async function openSettingsFromMobileDrawer(page: Page): Promise<void> {
  await page.locator('button[aria-label="Open sidebar"]:visible').click();
  await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
}

async function openMobileGeneralSettings(page: Page): Promise<void> {
  await openSettingsFromMobileDrawer(page);
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("button", { name: "General" }).dispatchEvent("click");
  await expect(dialog.getByTestId("settings-back-button")).toBeVisible();
}

async function expectStillOnChat(page: Page, chatUrl: string): Promise<void> {
  await expect(page).toHaveURL(chatUrl);
  await expect(page.getByTestId("composer-textarea")).toBeVisible();
}

test.describe("overlay history — Back closes the topmost overlay", () => {
  test.use({ viewport: MOBILE });

  test("Back over Settings stays on the chat and closes Settings", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await openSettingsFromMobileDrawer(page);
    await page.goBack();

    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expectStillOnChat(page, chatUrl);
  });

  test("Back over the command palette stays on the chat and closes the palette", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await page.getByRole("button", { name: "Search and commands" }).click();
    await expect(
      page.getByPlaceholder("Search actions & chats…"),
    ).toBeVisible();

    await page.goBack();

    await expect(
      page.getByPlaceholder("Search actions & chats…"),
    ).toHaveCount(0);
    await expectStillOnChat(page, chatUrl);
  });

  test("nested overlays close from the top: delete confirm, then Settings", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await openSettingsFromMobileDrawer(page);
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("button", { name: "Memory" }).dispatchEvent("click");
    await expect(settings.getByTestId("memory-dialog")).toBeVisible();
    await settings.getByTestId("memory-enabled-switch").dispatchEvent("click");
    await settings.getByTestId("memory-add-input").fill("Keep this fact.");
    await settings.getByTestId("memory-add-button").dispatchEvent("click");
    await expect(settings.getByTestId("memory-list")).toBeVisible();
    await settings.getByTestId("memory-delete-button").first().dispatchEvent("click");
    const confirm = page.getByRole("dialog", { name: "Delete fact?" });
    await expect(confirm).toBeVisible();

    await page.goBack();
    await expect(confirm).toHaveCount(0);
    await expect(settings).toBeVisible();
    await expect(settings.getByText("Keep this fact.")).toBeVisible();
    await expectStillOnChat(page, chatUrl);

    await page.goBack();
    await expect(settings).toHaveCount(0);
    await expectStillOnChat(page, chatUrl);
  });

  test("Back cancels a delete confirmation and keeps the conversation", async ({
    page,
  }) => {
    const id = await seedConversation(page, "Keep after Back");
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await openMobileDrawer(page);
    const row = page
      .getByRole("dialog", { name: "Navigation" })
      .locator(`[data-conversation-id="${id}"]`);
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("dialog", { name: "Delete conversation?" });
    await expect(confirm).toBeVisible();

    await page.goBack();

    await expectStillOnChat(page, chatUrl);
    await expect(confirm).toHaveCount(0);
    await expect(row).toBeVisible();
  });

  test("Back asks before discarding unsaved Settings custom instructions", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await openMobileGeneralSettings(page);
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByTestId("custom-instructions-toggle").dispatchEvent("click");
    await dialog
      .getByLabel("Custom instructions")
      .fill("Always answer in metric units.");

    await page.goBack();
    await expect(page.getByRole("dialog", { name: "Discard Changes?" })).toBeVisible();
    await expectStillOnChat(page, chatUrl);

    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(page.getByRole("dialog", { name: "Discard Changes?" })).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Custom instructions")).toHaveValue(
      "Always answer in metric units.",
    );

    await page.goBack();
    await page.getByTestId("discard-settings-changes").click();
    await expect(dialog).toHaveCount(0);
    await expectStillOnChat(page, chatUrl);

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    const reopenDialog = page.getByRole("dialog", { name: "Settings" });
    await reopenDialog
      .getByRole("button", { name: "General" })
      .dispatchEvent("click");
    await expect(reopenDialog.getByTestId("settings-back-button")).toBeVisible();
    await reopenDialog
      .getByTestId("custom-instructions-toggle")
      .dispatchEvent("click");
    await expect(reopenDialog.getByLabel("Custom instructions")).toHaveValue("");
  });
});

test.describe("overlay history — close paths, Forward, reload, navigation", () => {
  test.use({ viewport: MOBILE });

  test("Escape, the close button, and the backdrop leave no stale history entry", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await openSettingsFromMobileDrawer(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    // Settings sat on top of the drawer. Escape closes Settings only.
    await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(
      0,
    );

    await openSettingsFromMobileDrawer(page);
    await page
      .getByRole("dialog", { name: "Settings" })
      .getByRole("button", { name: "Close" })
      .click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(
      0,
    );

    await page.getByRole("button", { name: "Search and commands" }).click();
    await expect(
      page.getByPlaceholder("Search actions & chats…"),
    ).toBeVisible();
    await page.locator('[data-slot="dialog-backdrop"]').click({
      position: { x: 8, y: 8 },
    });
    await expect(
      page.getByPlaceholder("Search actions & chats…"),
    ).toHaveCount(0);

    await expectStillOnChat(page, chatUrl);
    await page.goBack();
    await expect(page).not.toHaveURL(chatUrl);
  });

  test("Forward reopens the overlay that Back closed", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await page.getByRole("button", { name: "Search and commands" }).click();
    await expect(
      page.getByPlaceholder("Search actions & chats…"),
    ).toBeVisible();

    await page.goBack();
    await expect(
      page.getByPlaceholder("Search actions & chats…"),
    ).toHaveCount(0);
    await expectStillOnChat(page, chatUrl);

    await page.goForward();
    await expect(
      page.getByPlaceholder("Search actions & chats…"),
    ).toBeVisible();
    await expectStillOnChat(page, chatUrl);
  });

  test("reload with an overlay open drops the overlay history entry", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await openMobileDrawer(page);

    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(
      0,
    );
    await expectStillOnChat(page, chatUrl);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const state = window.history.state as
            | { oluneOverlays?: unknown }
            | null;
          return state?.oluneOverlays ?? null;
        }),
      )
      .toBeNull();

    await page.goBack();
    await expect(page).not.toHaveURL(chatUrl);
  });

  test("opening an overlay keeps Next.js history state", async ({ page }) => {
    await page.goto("/?action=settings");
    await waitForBootstrap(page);
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expect(page).not.toHaveURL(/action=settings/);

    const state = await page.evaluate(() => window.history.state);
    expect(state).toEqual(
      expect.objectContaining({
        oluneOverlays: expect.any(Array),
      }),
    );
    const keys = Object.keys(state as Record<string, unknown>).filter(
      (key) => key !== "oluneOverlays",
    );
    expect(keys.length).toBeGreaterThan(0);

    await page.goBack();
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("choosing a chat from the drawer leaves history able to leave the page", async ({
    page,
  }) => {
    const id = await seedConversation(page, "Opened from drawer");
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();

    await openMobileDrawer(page);
    await page
      .getByRole("dialog", { name: "Navigation" })
      .locator(`[data-conversation-id="${id}"]`)
      .getByTestId("sidebar-conversation-link")
      .click();
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(
      0,
    );
    await expectStillOnChat(page, chatUrl);

    await page.goBack();
    await expect(page).not.toHaveURL(chatUrl);
  });

  test("closing two overlays and opening another leaves no stale history entry", async ({
    page,
  }) => {
    // No current product flow closes two overlays and opens another in one
    // turn. This harness drives the shared hook through the same Dialog
    // wiring the app uses. Overlay B is declared first so its close starts
    // history.back() before A closes and C opens.
    await page.goto("/overlay-history-harness");
    const harnessUrl = page.url();

    await page.getByRole("button", { name: "Open A", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Overlay A" })).toBeVisible();
    await page.getByRole("button", { name: "Open B" }).click();
    await expect(page.getByRole("dialog", { name: "Overlay B" })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const state = window.history.state as
            | { oluneOverlays?: unknown }
            | null;
          return Array.isArray(state?.oluneOverlays)
            ? state.oluneOverlays.length
            : 0;
        }),
      )
      .toBe(2);

    await page.getByRole("button", { name: "Close B and A, open C" }).click();
    await expect(page.getByRole("dialog", { name: "Overlay C" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Overlay A" })).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "Overlay B" })).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const state = window.history.state as
            | { oluneOverlays?: unknown }
            | null;
          return Array.isArray(state?.oluneOverlays)
            ? state.oluneOverlays.length
            : 0;
        }),
      )
      .toBe(1);

    await page
      .getByRole("dialog", { name: "Overlay C" })
      .getByRole("button", { name: "Close" })
      .click();
    await expect(page.getByRole("dialog", { name: "Overlay C" })).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const state = window.history.state as
            | { oluneOverlays?: unknown }
            | null;
          return state?.oluneOverlays ?? null;
        }),
      )
      .toBeNull();

    await page.goBack();
    await expect(page).not.toHaveURL(harnessUrl);
  });
});
