// Review findings for per-chat drafts. Each case is written so it fails on
// 30cc388 and passes after the accepted fixes.

import { expect, test, type BrowserContext, type Page } from "./coverage-fixture";

import { BE_URL, modelModeTrigger, waitForBootstrap } from "./helpers";

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}@example.com`;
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

async function readRevokedOwnerMarker(page: Page): Promise<string> {
  return page.evaluate(
    () => window.localStorage.getItem("olune.draftOwnersRevoked") ?? "",
  );
}

async function readDraftFallback(page: Page): Promise<string> {
  return page.evaluate(() => {
    const values = [
      window.localStorage.getItem("olune.draftFallback"),
      window.localStorage.getItem("olune.draftFallbacks"),
    ];
    return values.filter(Boolean).join("\n");
  });
}

async function readDraftStorage(page: Page): Promise<string> {
  const fallback = await page.evaluate(() => {
    const values = [
      window.localStorage.getItem("olune.draftFallback"),
      window.localStorage.getItem("olune.draftFallbacks"),
      window.localStorage.getItem("olune.draftOwnersRevoked"),
    ];
    return values.filter(Boolean).join("\n");
  });
  const rows = await readStoredDrafts(page);
  return `${fallback}\n${rows.map((row) => JSON.stringify(row)).join("\n")}`;
}

async function waitForDraftText(page: Page, text: string): Promise<void> {
  await expect
    .poll(async () => {
      const rows = await readStoredDrafts(page);
      return rows.some((row) => draftText(row.value) === text);
    })
    .toBe(true);
}

async function createChat(page: Page, title: string): Promise<string> {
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

async function openChat(page: Page, id: string): Promise<void> {
  await page
    .locator(`[data-conversation-id="${id}"]`)
    .getByTestId("sidebar-conversation-link")
    .click();
}

async function deleteChat(page: Page, id: string): Promise<void> {
  const row = page.locator(`[data-conversation-id="${id}"]`);
  await row.getByRole("button", { name: "Conversation actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
}

async function waitForSignedIn(page: Page): Promise<void> {
  await waitForBootstrap(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  await page.keyboard.press("Escape");
}

async function waitForGuest(page: Page): Promise<void> {
  await waitForBootstrap(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByRole("menuitem", { name: "Sign in" })).toBeVisible();
  await page.keyboard.press("Escape");
}

async function signUp(page: Page, email: string, password: string): Promise<void> {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  // Creating an account upgrades the guest in place, so the page does not reload.
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await waitForSignedIn(page);
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await Promise.all([
    page.waitForEvent("load"),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  await waitForSignedIn(page);
}

async function openSecondTab(
  context: BrowserContext,
  notice: "arrives" | "missed",
): Promise<Page> {
  const other = await context.newPage();
  if (notice === "missed") {
    await other.addInitScript(() => {
      class SilentChannel {
        postMessage(): void {}
        addEventListener(): void {}
        removeEventListener(): void {}
        close(): void {}
      }
      Object.defineProperty(window, "BroadcastChannel", {
        configurable: true,
        writable: true,
        value: SilentChannel,
      });
      const original = window.addEventListener.bind(window);
      window.addEventListener = ((
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ) => {
        if (type === "storage") return;
        return original(type, listener, options);
      }) as typeof window.addEventListener;
    });
  }
  await other.goto("/");
  return other;
}

async function deleteAccount(page: Page, email: string): Promise<void> {
  await openSettings(page);
  await page.getByTestId("delete-account-button").click();
  await page.getByTestId("delete-account-confirm-input").fill(email);
  await Promise.all([
    page.waitForEvent("load"),
    page.getByTestId("confirm-delete-account").click(),
  ]);
  await waitForGuest(page);
}

async function signOut(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Account menu" }).click();
  await Promise.all([
    page.waitForEvent("load"),
    page.getByRole("menuitem", { name: "Sign out" }).click(),
  ]);
  await waitForGuest(page);
}

test.describe("draft review findings", () => {
  test("F1 typing during draft load keeps the stored chat draft", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const scope = window as Window & { __draftGetDelayMs?: number };
      scope.__draftGetDelayMs = 0;
      const original = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function get(
        query: IDBValidKey | IDBKeyRange,
      ) {
        const request = original.call(this, query);
        const delay = scope.__draftGetDelayMs ?? 0;
        if (this.name !== "drafts" || delay <= 0) return request;
        const delayed = {
          result: undefined as unknown,
          error: null as DOMException | null,
          onsuccess: null as ((event: Event) => void) | null,
          onerror: null as ((event: Event) => void) | null,
        };
        request.onsuccess = () => {
          window.setTimeout(() => {
            delayed.result = request.result;
            delayed.onsuccess?.call(delayed, new Event("success"));
          }, delay);
        };
        request.onerror = () => {
          delayed.error = request.error;
          delayed.onerror?.call(delayed, new Event("error"));
        };
        return delayed as unknown as IDBRequest;
      };
    });

    const chatA = await createChat(page, "Chat A");
    const chatB = await createChat(page, "Chat B");
    await page.goto("/");
    await waitForBootstrap(page);

    await openChat(page, chatB);
    await page.getByTestId("composer-textarea").fill("DRAFT-B");
    await waitForDraftText(page, "DRAFT-B");

    await page.evaluate(() => {
      (window as Window & { __draftGetDelayMs?: number }).__draftGetDelayMs =
        800;
    });
    await openChat(page, chatA);
    await openChat(page, chatB);
    await page.getByTestId("composer-textarea").fill("TYPED-BEFORE-LOAD");
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "TYPED-BEFORE-LOAD",
    );
    await expect(page.getByTestId("composer-textarea")).toHaveValue("DRAFT-B", {
      timeout: 5000,
    });
    await openChat(page, chatA);
    await openChat(page, chatB);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("DRAFT-B");
    const rows = await readStoredDrafts(page);
    expect(rows.some((row) => draftText(row.value) === "DRAFT-B")).toBe(true);
    expect(rows.some((row) => draftText(row.value) === "TYPED-BEFORE-LOAD")).toBe(
      false,
    );
  });

  test("F2 clearing the session cookie hides the previous guest draft", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("SECRET-GUEST-DRAFT");
    await waitForDraftText(page, "SECRET-GUEST-DRAFT");

    await context.clearCookies();
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
  });

  test("F3 deleting an account removes its drafts so the same email cannot restore them", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-delete");
    const password = "draft-delete-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("ACCOUNT-DRAFT");
    await waitForDraftText(page, "ACCOUNT-DRAFT");

    await openSettings(page);
    await page.getByTestId("delete-account-button").click();
    await page.getByTestId("delete-account-confirm-input").fill(email);
    await Promise.all([
      page.waitForEvent("load"),
      page.getByTestId("confirm-delete-account").click(),
    ]);
    await waitForGuest(page);

    const leftover = await readStoredDrafts(page);
    expect(leftover.some((row) => draftText(row.value) === "ACCOUNT-DRAFT")).toBe(
      false,
    );

    await signUp(page, email, password);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
  });

  test("F4 deleting a chat removes that chat draft from storage", async ({
    page,
  }) => {
    const id = await createChat(page, "Delete me");
    await page.goto("/");
    await waitForBootstrap(page);
    await openChat(page, id);
    await page.getByTestId("composer-textarea").fill("DRAFT-ON-DELETED");
    await waitForDraftText(page, "DRAFT-ON-DELETED");

    await deleteChat(page, id);
    await expect(page.locator(`[data-conversation-id="${id}"]`)).toHaveCount(0);
    await expect
      .poll(async () => {
        const rows = await readStoredDrafts(page);
        return rows.some(
          (row) =>
            row.key.includes(id) || draftText(row.value) === "DRAFT-ON-DELETED",
        );
      })
      .toBe(false);
  });

  test("F4 bulk delete removes drafts for every deleted chat", async ({
    page,
  }) => {
    const first = await createChat(page, "Bulk one");
    const second = await createChat(page, "Bulk two");
    await page.goto("/");
    await waitForBootstrap(page);

    await openChat(page, first);
    await page.getByTestId("composer-textarea").fill("BULK-DRAFT");
    await waitForDraftText(page, "BULK-DRAFT");

    await page.getByTestId("sidebar-select-toggle").click();
    await page
      .locator(`[data-conversation-id="${first}"]`)
      .getByTestId("sidebar-conversation-checkbox")
      .click();
    await page
      .locator(`[data-conversation-id="${second}"]`)
      .getByTestId("sidebar-conversation-checkbox")
      .click();
    await page.getByTestId("sidebar-bulk-delete").click();
    await page.getByTestId("sidebar-bulk-delete-confirm").click();
    await expect(page.locator(`[data-conversation-id="${first}"]`)).toHaveCount(0);

    await expect
      .poll(async () => {
        const rows = await readStoredDrafts(page);
        return rows.some((row) => draftText(row.value) === "BULK-DRAFT");
      })
      .toBe(false);
  });

  test("F5 a failed chat delete does not copy that draft onto a new chat", async ({
    page,
  }) => {
    const id = await createChat(page, "Keep after fail");
    await page.goto("/");
    await waitForBootstrap(page);
    await openChat(page, id);
    await page.getByTestId("composer-textarea").fill("KEEP-IF-DELETE-FAILS");
    await waitForDraftText(page, "KEEP-IF-DELETE-FAILS");

    await page.route(`**/api/conversations/${id}`, async (route) => {
      if (route.request().method() === "DELETE") {
        await route.fulfill({ status: 500, body: "nope" });
        return;
      }
      await route.continue();
    });
    await deleteChat(page, id);
    await expect(page.locator(`[data-conversation-id="${id}"]`)).toBeVisible();

    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
    await openChat(page, id);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "KEEP-IF-DELETE-FAILS",
    );
  });

  test("F6 a chat with no draft starts from the saved tool defaults", async ({
    page,
  }) => {
    const chatA = await createChat(page, "Tools A");
    const chatB = await createChat(page, "Tools B");
    await page.goto("/");
    await waitForBootstrap(page);

    await page.route("**/api/preferences", async (route) => {
      if (route.request().method() === "PUT") {
        await route.fulfill({ status: 500, body: "blocked" });
        return;
      }
      await route.continue();
    });

    await openChat(page, chatA);
    await modelModeTrigger(page).click();
    await page.getByTestId("json-mode-toggle").click();
    await page.keyboard.press("Escape");
    await page.getByTestId("composer-textarea").fill("A-TEXT");
    await waitForDraftText(page, "A-TEXT");

    await openChat(page, chatB);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await modelModeTrigger(page).click();
    await expect(page.getByTestId("json-mode-toggle")).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  test("F8 unsaved per-conversation caps ask before Settings closes", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await openSettings(page);
    await page.getByTestId("conversation-cap-input").fill("1.23");
    await page.getByRole("button", { name: "Close" }).click();
    await expect(
      page.getByRole("dialog", { name: "Discard Changes?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(page.getByTestId("conversation-cap-input")).toHaveValue("1.23");
  });

  test("F8 unsaved project caps ask before Settings closes", async ({
    page,
  }) => {
    await page.request.get(`${BE_URL}/api/bootstrap`);
    const created = await page.request.post(`${BE_URL}/api/projects`, {
      data: { name: "Cap project" },
    });
    expect(created.status()).toBe(201);
    await page.goto("/");
    await waitForBootstrap(page);
    await openSettings(page);
    await page.getByTestId("project-defaults-toggle").click();
    await page.getByTestId("project-cap-input").fill("4.56");
    await page.getByRole("button", { name: "Close" }).click();
    await expect(
      page.getByRole("dialog", { name: "Discard Changes?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(page.getByTestId("project-cap-input")).toHaveValue("4.56");
  });

  test("F9 Sign in to upgrade asks before discarding dirty Settings", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await openSettings(page);
    await page.getByTestId("custom-instructions-toggle").click();
    await page.getByLabel("Custom instructions").fill("UNSAVED-SIGNIN");
    await page.getByRole("button", { name: "Sign in to upgrade" }).click();
    await expect(
      page.getByRole("dialog", { name: "Discard Changes?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(page.getByLabel("Custom instructions")).toHaveValue(
      "UNSAVED-SIGNIN",
    );
  });

  test("F10 a temporary draft asks before the tab unloads", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    await page.getByTestId("composer-textarea").fill("TEMP-LEAVE");

    const prompted = await page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prompted).toBe(true);

    const stored = await readStoredDrafts(page);
    expect(stored.some((row) => draftText(row.value) === "TEMP-LEAVE")).toBe(
      false,
    );
  });

  test("F11 signing in keeps the guest new-chat draft unless the account already has one", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-login");
    const password = "draft-login-password";
    await signUp(page, email, password);
    await signOut(page);

    await page.getByTestId("composer-textarea").fill("GUEST-THEN-SIGNIN");
    await waitForDraftText(page, "GUEST-THEN-SIGNIN");
    await signIn(page, email, password);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "GUEST-THEN-SIGNIN",
    );
    await expect(page.getByTestId("sidebar-draft-row")).toBeVisible();

    await signOut(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
  });

  test("F11 signing in keeps the account draft when both sides have one", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-login-keep");
    const password = "draft-login-keep-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("ACCOUNT-KEEPS");
    await waitForDraftText(page, "ACCOUNT-KEEPS");
    await signOut(page);

    await page.getByTestId("composer-textarea").fill("GUEST-LOSES");
    await waitForDraftText(page, "GUEST-LOSES");
    await signIn(page, email, password);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "ACCOUNT-KEEPS",
    );
    await expect(page.getByText("Kept your saved draft")).toBeVisible();
  });

  test("pagehide flushes a pending persisted draft and never writes a temporary draft", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("RELOAD-TOO-SOON");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    await expect
      .poll(
        async () => {
          const rows = await readStoredDrafts(page);
          return rows.some((row) => draftText(row.value) === "RELOAD-TOO-SOON");
        },
        { timeout: 250 },
      )
      .toBe(true);
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "RELOAD-TOO-SOON",
    );

    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
    await page.getByTestId("composer-textarea").fill("TEMP-PAGEHIDE");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    const stored = await readStoredDrafts(page);
    expect(stored.some((row) => draftText(row.value) === "TEMP-PAGEHIDE")).toBe(
      false,
    );
  });

  test("F12 a real reload inside the debounce keeps the latest draft", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("SETTLED-THEN-RELOAD");
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "SETTLED-THEN-RELOAD",
    );
    await expect(page.getByTestId("sidebar-draft-row")).toContainText(
      "SETTLED-THEN-RELOAD",
    );
  });

  test("F12 a temporary draft stays empty after a real reload", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
    await page.getByTestId("composer-textarea").fill("TEMP-RELOAD");
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    const stored = await readStoredDrafts(page);
    expect(stored.some((row) => draftText(row.value) === "TEMP-RELOAD")).toBe(
      false,
    );
  });

  test("F12 deleting a draft does not revive it from the reload fallback", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("DELETE-FALLBACK");
    await expect(page.getByTestId("sidebar-draft-row")).toBeVisible();
    await page.getByTestId("sidebar-draft-delete").click();
    await page.getByTestId("confirm-delete-draft").click();
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
  });

  test("F12 sign-out does not show the account fallback to the next guest", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-fallback-out");
    const password = "draft-fallback-out-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("ACCOUNT-FALLBACK");
    await signOut(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
    await signIn(page, email, password);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "ACCOUNT-FALLBACK",
    );
  });

  test("F14 a guest bootstrap without id does not restore a draft after cookie clear", async ({
    page,
    context,
  }) => {
    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as {
        account?: { id?: string };
      };
      if (body.account) delete body.account.id;
      await route.fulfill({
        response,
        json: body,
      });
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("NO-ID-GUEST-DRAFT");
    await page.waitForTimeout(700);
    await context.clearCookies();
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    await expect(page.getByTestId("sidebar-draft-row")).toHaveCount(0);
  });

  test("F12 an immediate reload of an existing chat keeps that chat draft", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const id = await createChat(page, "Reload chat");
    await page.goto("/");
    await waitForBootstrap(page);
    await openChat(page, id);
    await page.getByTestId("composer-textarea").fill("CHAT-IMMEDIATE-RELOAD");
    await page.reload();
    await waitForBootstrap(page);
    await openChat(page, id);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "CHAT-IMMEDIATE-RELOAD",
    );
  });

  test("F16 a stale fallback does not replace newer IndexedDB text", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("NEWER-IDB");
    await waitForDraftText(page, "NEWER-IDB");
    const owner = await page.evaluate(() =>
      window.localStorage.getItem("olune.draftOwner"),
    );
    await page.close();
    const next = await context.newPage();
    await next.addInitScript((draftOwner) => {
      const tools = { webSearch: false, jsonMode: false, deepResearch: false };
      window.localStorage.setItem(
        "olune.draftFallback",
        JSON.stringify({
          owner: draftOwner,
          slot: "__new_chat__",
          text: "STALE-FALLBACK",
          tools,
          hasAttachments: false,
        }),
      );
      window.localStorage.setItem(
        "olune.draftFallbacks",
        JSON.stringify({
          [`${draftOwner}::__new_chat__`]: {
            owner: draftOwner,
            slot: "__new_chat__",
            text: "STALE-FALLBACK",
            tools,
            editedAt: 1,
            seq: 1,
            deleted: false,
          },
        }),
      );
    }, owner);
    await next.goto("/");
    await waitForBootstrap(next);
    await expect(next.getByTestId("composer-textarea")).toHaveValue("NEWER-IDB");
    await waitForDraftText(next, "NEWER-IDB");
  });

  test("F16 closing a stale tab does not replace the newer tab draft", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("TAB1-STALE");
    const other = await context.newPage();
    await other.goto("/");
    await waitForBootstrap(other);
    await other.getByTestId("composer-textarea").fill("TAB2-NEW");
    await waitForDraftText(other, "TAB2-NEW");
    await page.close();
    const fresh = await context.newPage();
    await fresh.goto("/");
    await waitForBootstrap(fresh);
    await expect(fresh.getByTestId("composer-textarea")).toHaveValue("TAB2-NEW");
    await other.close();
  });

  test("F16 a sent draft does not return from a leftover fallback", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("SEND-THEN-RELOAD");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
    const owner = await page.evaluate(() =>
      window.localStorage.getItem("olune.draftOwner"),
    );
    await page.close();
    const next = await context.newPage();
    await next.addInitScript((draftOwner) => {
      const tools = { webSearch: false, jsonMode: false, deepResearch: false };
      const key = `${draftOwner}::__new_chat__`;
      const raw = window.localStorage.getItem("olune.draftFallbacks");
      const map = raw ? (JSON.parse(raw) as Record<string, { deleted?: boolean; seq?: number }>) : {};
      const current = map[key];
      if (current?.deleted && (current.seq ?? 0) > 1) return;
      window.localStorage.setItem(
        "olune.draftFallback",
        JSON.stringify({
          owner: draftOwner,
          slot: "__new_chat__",
          text: "SEND-THEN-RELOAD",
          tools,
          hasAttachments: false,
        }),
      );
      map[key] = {
        owner: draftOwner,
        slot: "__new_chat__",
        text: "SEND-THEN-RELOAD",
        tools,
        editedAt: 1,
        seq: 1,
        deleted: false,
      };
      window.localStorage.setItem("olune.draftFallbacks", JSON.stringify(map));
    }, owner);
    await next.goto("/");
    await waitForBootstrap(next);
    // Restore is async after the composer mounts. An immediate empty check
    // can pass before a leftover fallback writes the sent text back.
    const restoredSentText = await next
      .getByTestId("composer-textarea")
      .evaluate(async (element) => {
        const field = element as HTMLTextAreaElement;
        const start = Date.now();
        while (Date.now() - start < 2000) {
          if (field.value === "SEND-THEN-RELOAD") return true;
          await new Promise((resolve) => window.setTimeout(resolve, 50));
        }
        return field.value === "SEND-THEN-RELOAD";
      });
    expect(restoredSentText).toBe(false);
    await expect(next.getByTestId("composer-textarea")).toHaveValue("");
  });

  test("F17 an immediate reload keeps a visible attached file", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-file-input").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("draft file"),
    });
    await expect(page.getByText("notes.txt")).toBeVisible();
    await page.getByTestId("composer-textarea").fill("FILE-AND-TEXT");
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "FILE-AND-TEXT",
    );
    await expect(page.getByText("notes.txt")).toBeVisible();
  });

  test("F18 account deletion removes the draft fallback", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-fallback-delete");
    const password = "draft-fallback-delete-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("DELETE-ACCOUNT-SECRET");
    await waitForDraftText(page, "DELETE-ACCOUNT-SECRET");
    await page.evaluate(() => {
      const owner = window.localStorage.getItem("olune.draftOwner");
      const tools = { webSearch: false, jsonMode: false, deepResearch: false };
      window.localStorage.setItem(
        "olune.draftFallback",
        JSON.stringify({
          owner,
          slot: "__new_chat__",
          text: "DELETE-ACCOUNT-SECRET",
          tools,
          hasAttachments: false,
        }),
      );
      window.localStorage.setItem(
        "olune.draftFallbacks",
        JSON.stringify({
          [`${owner}::__new_chat__`]: {
            owner,
            slot: "__new_chat__",
            text: "DELETE-ACCOUNT-SECRET",
            tools,
            editedAt: Date.now(),
            seq: 1,
            deleted: false,
          },
        }),
      );
    });
    await openSettings(page);
    await page.getByTestId("delete-account-button").click();
    await page.getByTestId("delete-account-confirm-input").fill(email);
    await Promise.all([
      page.waitForEvent("load"),
      page.getByTestId("confirm-delete-account").click(),
    ]);
    await waitForGuest(page);
    const leftover = await page.evaluate(() => {
      const values = [
        window.localStorage.getItem("olune.draftFallback"),
        window.localStorage.getItem("olune.draftFallbacks"),
      ];
      return values.filter(Boolean).join("\n");
    });
    expect(leftover).not.toContain("DELETE-ACCOUNT-SECRET");
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
  });

  test("F19 deleting an account stops the other tab from writing that draft", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-delete-tab");
    const password = "draft-delete-tab-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("DELETE-PENDING");
    await waitForDraftText(page, "DELETE-PENDING");
    const other = await context.newPage();
    await other.goto("/");
    await waitForSignedIn(other);
    await other.getByTestId("composer-textarea").fill("DELETE-PENDING-TAB2");
    await openSettings(page);
    await page.getByTestId("delete-account-button").click();
    await page.getByTestId("delete-account-confirm-input").fill(email);
    await Promise.all([
      page.waitForEvent("load"),
      page.getByTestId("confirm-delete-account").click(),
    ]);
    await waitForGuest(page);
    await expect(other.getByTestId("composer-textarea")).toHaveValue("");
    await other.close();
    const leftover = await readDraftStorage(page);
    expect(leftover).not.toContain("DELETE-PENDING");
    expect(leftover).not.toContain("DELETE-PENDING-TAB2");
    const marker = await readRevokedOwnerMarker(page);
    expect(marker).not.toContain("DELETE-PENDING");
    expect(marker).not.toContain(email);
  });

  test("F19 deleting an account stops a later edit in the other tab", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-delete-edit");
    const password = "draft-delete-edit-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("DELETE-PENDING");
    await waitForDraftText(page, "DELETE-PENDING");
    const other = await context.newPage();
    await other.goto("/");
    await waitForSignedIn(other);
    await other.getByTestId("composer-textarea").fill("DELETE-PENDING-TAB2");
    await openSettings(page);
    await page.getByTestId("delete-account-button").click();
    await page.getByTestId("delete-account-confirm-input").fill(email);
    await Promise.all([
      page.waitForEvent("load"),
      page.getByTestId("confirm-delete-account").click(),
    ]);
    await waitForGuest(page);
    await other.getByTestId("composer-textarea").fill("DELETE-OTHER-TAB-EDIT");
    await other.waitForTimeout(700);
    const leftover = await readDraftStorage(other);
    expect(leftover).not.toContain("DELETE-PENDING");
    expect(leftover).not.toContain("DELETE-PENDING-TAB2");
    expect(leftover).not.toContain("DELETE-OTHER-TAB-EDIT");
    const marker = await readRevokedOwnerMarker(other);
    expect(marker).not.toContain("DELETE-OTHER-TAB-EDIT");
    expect(marker).not.toContain(email);
    await other.close();
  });

  test("F19 sign-out stops the other tab close and later sign-in still saves", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-signout-tab");
    const password = "draft-signout-tab-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("SIGNOUT-KEEP");
    await waitForDraftText(page, "SIGNOUT-KEEP");
    const other = await context.newPage();
    await other.goto("/");
    await waitForSignedIn(other);
    await other.getByTestId("composer-textarea").fill("SIGNOUT-TAB2");
    await waitForDraftText(other, "SIGNOUT-TAB2");
    await signOut(page);
    await expect(other.getByTestId("composer-textarea")).toHaveValue("");
    await other.close();
    const fallback = await readDraftFallback(page);
    expect(fallback).not.toContain("SIGNOUT-TAB2");
    const marker = await readRevokedOwnerMarker(page);
    expect(marker).not.toContain("SIGNOUT-TAB2");
    expect(marker).not.toContain(email);
    await signIn(page, email, password);
    await page.getByTestId("composer-textarea").fill("SIGNOUT-AFTER-LOGIN");
    await waitForDraftText(page, "SIGNOUT-AFTER-LOGIN");
  });

  test("F19 sign-out stops a later edit in the other tab and later sign-in still saves", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-signout-edit");
    const password = "draft-signout-edit-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("SIGNOUT-KEEP");
    await waitForDraftText(page, "SIGNOUT-KEEP");
    const other = await context.newPage();
    await other.goto("/");
    await waitForSignedIn(other);
    await other.getByTestId("composer-textarea").fill("SIGNOUT-TAB2");
    await waitForDraftText(other, "SIGNOUT-TAB2");
    await signOut(page);
    await expect(other.getByTestId("composer-textarea")).toHaveValue("");
    await other.getByTestId("composer-textarea").fill("SIGNOUT-OTHER-TAB-EDIT");
    await other.waitForTimeout(700);
    const leftover = await readDraftStorage(other);
    expect(leftover).not.toContain("SIGNOUT-OTHER-TAB-EDIT");
    const marker = await readRevokedOwnerMarker(other);
    expect(marker).not.toContain("SIGNOUT-OTHER-TAB-EDIT");
    expect(marker).not.toContain(email);
    await signIn(page, email, password);
    await page.getByTestId("composer-textarea").fill("SIGNOUT-AFTER-LOGIN");
    await waitForDraftText(page, "SIGNOUT-AFTER-LOGIN");
    await other.close();
  });

  test("F20 after sign-in the other tab can save again", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const email = uniqueEmail("draft-relogin-tab");
    const password = "draft-relogin-tab-password";
    await signUp(page, email, password);
    await page.getByTestId("composer-textarea").fill("RELOGIN-KEEP");
    await waitForDraftText(page, "RELOGIN-KEEP");
    const other = await openSecondTab(context, "arrives");
    await waitForSignedIn(other);
    await signOut(page);
    await signIn(page, email, password);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "RELOGIN-KEEP",
    );
    await other.getByTestId("composer-textarea").fill("RELOGIN-TAB2-AFTER");
    await waitForDraftText(other, "RELOGIN-TAB2-AFTER");
    await other.reload();
    await waitForSignedIn(other);
    await expect(other.getByTestId("composer-textarea")).toHaveValue(
      "RELOGIN-TAB2-AFTER",
    );
    await other.close();
  });

  test("F20 two-tab identity changes follow the shared owner marker", async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    const cases: Array<{
      name: string;
      notice: "arrives" | "missed";
      action:
        | "sign-out"
        | "delete"
        | "same-account-sign-in"
        | "different-account-sign-in"
        | "guest"
        | "same-email-signup";
    }> = [
      { name: "sign-out notice arrives", notice: "arrives", action: "sign-out" },
      { name: "sign-out notice missed", notice: "missed", action: "sign-out" },
      { name: "deletion notice arrives", notice: "arrives", action: "delete" },
      { name: "deletion notice missed", notice: "missed", action: "delete" },
      {
        name: "same-account sign-in notice arrives",
        notice: "arrives",
        action: "same-account-sign-in",
      },
      {
        name: "same-account sign-in notice missed",
        notice: "missed",
        action: "same-account-sign-in",
      },
      {
        name: "different-account sign-in notice arrives",
        notice: "arrives",
        action: "different-account-sign-in",
      },
      {
        name: "different-account sign-in notice missed",
        notice: "missed",
        action: "different-account-sign-in",
      },
      { name: "guest after sign-out notice arrives", notice: "arrives", action: "guest" },
      { name: "guest after sign-out notice missed", notice: "missed", action: "guest" },
      {
        name: "same-email signup after deletion notice arrives",
        notice: "arrives",
        action: "same-email-signup",
      },
      {
        name: "same-email signup after deletion notice missed",
        notice: "missed",
        action: "same-email-signup",
      },
    ];

    for (const row of cases) {
      await context.clearCookies();
      await page.goto("/");
      await waitForBootstrap(page);
      await page.evaluate(() => {
        window.localStorage.clear();
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            const req = indexedDB.deleteDatabase("olune-offline");
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
            req.onblocked = () => resolve();
          }),
      );
      await page.goto("/");
      await waitForBootstrap(page);

      const email = uniqueEmail(`draft-f20-${row.action}`);
      const password = "draft-f20-password";
      await signUp(page, email, password);
      await page.getByTestId("composer-textarea").fill("F20-KEEP");
      await waitForDraftText(page, "F20-KEEP");
      const other = await openSecondTab(context, row.notice);
      await waitForSignedIn(other);
      await other.getByTestId("composer-textarea").fill("F20-BEFORE");
      await waitForDraftText(other, "F20-BEFORE");

      if (row.action === "delete" || row.action === "same-email-signup") {
        await deleteAccount(page, email);
      } else {
        await signOut(page);
      }

      if (row.notice === "arrives") {
        await expect(
          other.getByTestId("composer-textarea"),
          row.name,
        ).toHaveValue("");
      }
      await other.getByTestId("composer-textarea").fill("F20-WHILE-BLOCKED");
      await other.waitForTimeout(700);
      let leftover = await readDraftStorage(other);
      expect(leftover, row.name).not.toContain("F20-WHILE-BLOCKED");

      if (row.action === "sign-out" || row.action === "guest") {
        await page.getByTestId("composer-textarea").fill("F20-GUEST");
        await waitForDraftText(page, "F20-GUEST");
        leftover = await readDraftStorage(page);
        expect(leftover, row.name).not.toContain("F20-WHILE-BLOCKED");
      }

      if (row.action === "same-account-sign-in") {
        await signIn(page, email, password);
        await other.getByTestId("composer-textarea").fill("F20-AFTER-RELOGIN");
        await waitForDraftText(other, "F20-AFTER-RELOGIN");
        leftover = await readDraftStorage(other);
        expect(leftover, row.name).not.toContain("F20-WHILE-BLOCKED");
        await other.reload();
        await waitForSignedIn(other);
        await expect(
          other.getByTestId("composer-textarea"),
          row.name,
        ).toHaveValue("F20-AFTER-RELOGIN");
      }

      if (row.action === "different-account-sign-in") {
        const otherEmail = uniqueEmail("draft-f20-other");
        await signUp(page, otherEmail, password);
        await page.getByTestId("composer-textarea").fill("F20-ACCOUNT-B");
        await waitForDraftText(page, "F20-ACCOUNT-B");
        await other.getByTestId("composer-textarea").fill("F20-OLD-ACCOUNT");
        await other.waitForTimeout(700);
        leftover = await readDraftStorage(other);
        expect(leftover, row.name).not.toContain("F20-OLD-ACCOUNT");
        expect(leftover, row.name).toContain("F20-ACCOUNT-B");
        await other.reload();
        await waitForSignedIn(other);
        await expect(
          other.getByTestId("composer-textarea"),
          row.name,
        ).toHaveValue("F20-ACCOUNT-B");
      }

      if (row.action === "delete") {
        leftover = await readDraftStorage(page);
        expect(leftover, row.name).not.toContain("F20-KEEP");
        expect(leftover, row.name).not.toContain("F20-BEFORE");
        expect(leftover, row.name).not.toContain("F20-WHILE-BLOCKED");
        await page.getByTestId("composer-textarea").fill("F20-GUEST-AFTER-DELETE");
        await waitForDraftText(page, "F20-GUEST-AFTER-DELETE");
      }

      if (row.action === "same-email-signup") {
        await signUp(page, email, password);
        await expect(
          page.getByTestId("composer-textarea"),
          row.name,
        ).toHaveValue("");
        leftover = await readDraftStorage(page);
        expect(leftover, row.name).not.toContain("F20-KEEP");
        expect(leftover, row.name).not.toContain("F20-BEFORE");
        await page.getByTestId("composer-textarea").fill("F20-NEW-ACCOUNT");
        await waitForDraftText(page, "F20-NEW-ACCOUNT");
      }

      const marker = await readRevokedOwnerMarker(page);
      expect(marker, row.name).not.toContain(email);
      expect(marker, row.name).not.toContain("F20-");
      await other.close();
    }
  });
});
