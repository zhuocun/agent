// Per-chat drafts: text, files, and tools survive reload and conversation
// switches. An unsent new chat appears as a Draft row. Temporary chats keep
// drafts in memory only and ask before discarding. Drafts stay with the
// account or guest that wrote them.

import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, modelModeTrigger, waitForBootstrap } from "./helpers";

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}@example.com`;
}

async function selectTier(page: Page, label: string): Promise<void> {
  await modelModeTrigger(page).click();
  await page
    .locator('[data-slot="dropdown-menu-item"]:visible', { hasText: label })
    .first()
    .click();
  await expect(
    page.locator('[data-slot="dropdown-menu-item"]:visible'),
  ).toHaveCount(0);
}

async function openTools(page: Page): Promise<void> {
  await modelModeTrigger(page).click();
}

async function readStoredDrafts(
  page: Page,
): Promise<Array<{ key: string; value: unknown }>> {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open("olune-offline", 1);
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction("drafts", "readonly");
            const values = tx.objectStore("drafts").getAll();
            const keys = tx.objectStore("drafts").getAllKeys();
            tx.oncomplete = () => {
              const rows = (keys.result as unknown[]).map((key, index) => ({
                key: String(key),
                value: (values.result as unknown[])[index],
              }));
              resolve(rows);
            };
            tx.onerror = () => resolve([]);
          } catch {
            resolve([]);
          }
        };
        req.onerror = () => resolve([]);
      }),
  );
}

function draftText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (
    typeof value === "object" &&
    value !== null &&
    "text" in value &&
    typeof (value as { text: unknown }).text === "string"
  ) {
    return (value as { text: string }).text;
  }
  return null;
}

async function waitForDraftText(page: Page, text: string): Promise<void> {
  await expect
    .poll(async () => {
      const rows = await readStoredDrafts(page);
      return rows.some((row) => draftText(row.value) === text);
    })
    .toBe(true);
}

async function enableTemporaryChat(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
  await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
}

test.describe("composer drafts", () => {
  test("text, files, and tools survive a reload and a chat switch", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    const created = await page.request.post(`${BE_URL}/api/conversations`, {
      data: { selectedTierId: "smart", isTemporary: false },
    });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()) as { id: string };
    await page.reload();
    await waitForBootstrap(page);

    await selectTier(page, "Smart");
    await page.getByTestId("composer-file-input").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("draft file"),
    });
    await expect(page.getByText("notes.txt")).toBeVisible();
    await openTools(page);
    await page.getByTestId("json-mode-toggle").click();
    await page.keyboard.press("Escape");
    await page
      .getByTestId("composer-textarea")
      .fill("Keep this draft across reload");
    await waitForDraftText(page, "Keep this draft across reload");
    await expect(page.getByTestId("sidebar-draft-row")).toBeVisible();

    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Keep this draft across reload",
    );
    await expect(page.getByText("notes.txt")).toBeVisible();
    await openTools(page);
    await expect(page.getByTestId("json-mode-toggle")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.keyboard.press("Escape");

    await page
      .locator(`[data-conversation-id="${id}"]`)
      .getByTestId("sidebar-conversation-link")
      .click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await page.getByTestId("sidebar-draft-link").click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Keep this draft across reload",
    );
    await expect(page.getByText("notes.txt")).toBeVisible();
    await openTools(page);
    await expect(page.getByTestId("json-mode-toggle")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test("an unsent new chat shows a Draft row that can be deleted", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("Unsent new chat");
    await waitForDraftText(page, "Unsent new chat");
    await expect(page.getByTestId("sidebar-draft-row")).toContainText("Draft");
    await page.getByTestId("sidebar-draft-delete").click();
    await page.getByTestId("confirm-delete-draft").click();
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
  });

  test("a temporary chat draft is not stored and asks before leaving", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("Saved new chat draft");
    await waitForDraftText(page, "Saved new chat draft");

    await enableTemporaryChat(page);
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await page.getByTestId("composer-textarea").fill("Temporary draft");
    await page.waitForTimeout(700);

    const stored = await readStoredDrafts(page);
    expect(stored.some((row) => draftText(row.value) === "Temporary draft")).toBe(
      false,
    );
    expect(
      stored.some((row) => draftText(row.value) === "Saved new chat draft"),
    ).toBe(true);

    await page.getByTestId("sidebar-new-chat").click();
    await expect(
      page.getByRole("dialog", { name: "Discard this message?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Temporary draft",
    );
    await page.getByTestId("sidebar-new-chat").click();
    await page.getByTestId("discard-temporary-draft").click();
    await expect(page.getByTestId("temporary-chat-banner")).toHaveCount(0);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Saved new chat draft",
    );
    await expect(page.getByTestId("sidebar-draft-row")).toBeVisible();
  });

  test("drafts stay with their owner and old text-only drafts still restore", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("olune-offline", 1);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("drafts", "readwrite");
          tx.objectStore("drafts").put("Legacy text draft", "__new_chat__");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    });
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Legacy text draft",
    );

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign in" }).click();
    await page.getByRole("button", { name: "Create an account" }).click();
    const email = uniqueEmail("draft-owner");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("draft-owner-password");
    await page
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Legacy text draft",
    );

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign in" }).click();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("draft-owner-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Legacy text draft",
    );
  });
});
