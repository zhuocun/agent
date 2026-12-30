// Command palette + slash-command popover (Flows 6, 19) E2E.
//
// Drives the real fake-provider BE on :8000 through the FE. Closes the ST-4
// coverage gaps on `command-palette.tsx` and `slash-commands-popover.tsx`:
//   - palette summon (Cmd/Ctrl+K), arrow-key navigation, Enter-to-dispatch
//   - type-to-search conversations (the debounced `searchConversations` path)
//     and click-to-navigate
//   - the in-palette filter-mode toggle (enter via the slider button AND the
//     "Advanced search" action row) and the "Back to commands" exit
//   - the composer slash popover: open on "/", filter, pick (prefill),
//     no-match empty state, and outside-click dismissal
//
// Each test gets a fresh browser context => fresh anon user => clean slate.

import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

// Create a conversation with a searchable title; returns its id. Mirrors the
// seed helper in history-search.spec.ts.
async function seedConversation(
  request: import("@playwright/test").APIRequestContext,
  title: string,
): Promise<string> {
  const created = await request.post(`${BE_URL}/api/conversations`, {
    data: { selectedTierId: "smart", isTemporary: false },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const patched = await request.patch(`${BE_URL}/api/conversations/${id}`, {
    data: { title },
  });
  expect(patched.status()).toBe(200);
  return id as string;
}

const PALETTE_PLACEHOLDER = "Search actions & chats…";

// The palette and popovers load their code after the page is ready, so a press
// can be answered later than an assertion waits. These find a chunk by a string
// only it holds, which survives hashed file names.
const PALETTE_CODE = "palette-filter-toggle";
const POPOVER_CODE = "popover-description";

// Counts the scripts holding `code` that reached the page. `gate` holds them
// back until it resolves. The route reads each body itself, because the browser
// does not always keep a large script's body to be read afterwards.
async function watchCode(page: Page, code: string, gate?: Promise<void>) {
  const scripts = { held: 0, served: 0 };
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "script") return route.fallback();
    const response = await route.fetch();
    const wanted = (await response.text()).includes(code);
    if (wanted) {
      scripts.held += 1;
      await gate;
    }
    await route.fulfill({ response });
    if (wanted) scripts.served += 1;
  });
  return scripts;
}

// Load the app and wait for the code the next key press needs.
async function openWith(page: Page, code: string): Promise<void> {
  const scripts = await watchCode(page, code);
  await page.goto("/");
  await waitForBootstrap(page);
  await expect.poll(() => scripts.served).toBeGreaterThan(0);
}

// `watchCode` fetches every script itself, and the app preloads code in the
// background. A fetch still under way when a test ends must not fail it.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test.describe("command palette", () => {
  test("arrow-key navigation moves the active option, Enter dispatches an action", async ({
    page,
  }) => {
    await openWith(page, PALETTE_CODE);

    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByPlaceholder(PALETTE_PLACEHOLDER);
    await expect(input).toBeVisible();

    // The combobox input points at the active option via aria-activedescendant;
    // ArrowDown/ArrowUp must move it (the keyboard-nav branch the gap report
    // flagged at command-palette.tsx:480-491).
    const first = await input.getAttribute("aria-activedescendant");
    expect(first).toBeTruthy();
    await input.press("ArrowDown");
    const afterDown = await input.getAttribute("aria-activedescendant");
    expect(afterDown).not.toBe(first);
    await input.press("ArrowUp");
    const afterUp = await input.getAttribute("aria-activedescendant");
    expect(afterUp).toBe(first);

    // Type-to-filter, then Enter dispatches the highlighted action. "Open
    // settings" routes through runItem -> action.run() -> the Settings hub.
    await input.fill("Open settings");
    await expect(
      page.getByRole("option", { name: "Open settings" }),
    ).toBeVisible();
    await input.press("Enter");

    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  });

  test("typing a query runs a remote conversation search; a result navigates", async ({
    page,
  }) => {
    await page.request.get(`${BE_URL}/api/bootstrap`);
    const convoId = await seedConversation(page.request, "peregrine launch plan");

    await openWith(page, PALETTE_CODE);

    // Watch the debounced /api/conversations/search round-trip the palette fires
    // (command-palette.tsx:254-265 — the `searchConversations` effect).
    const searchResponse = page.waitForResponse(
      (r) =>
        /\/api\/conversations\/search(\?|$)/.test(r.url()) &&
        r.request().method() === "GET",
    );

    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByPlaceholder(PALETTE_PLACEHOLDER);
    await expect(input).toBeVisible();
    await input.fill("peregrine");
    expect((await searchResponse).status()).toBe(200);

    const result = page.getByRole("option", { name: /peregrine launch plan/ });
    await expect(result).toBeVisible();
    await result.click();

    // Palette closes and the clicked conversation becomes active (its row shows
    // in the sidebar). runItem's conversation branch + onSelectConversation.
    await expect(page.getByPlaceholder(PALETTE_PLACEHOLDER)).toHaveCount(0);
    await expect(
      page.locator(`[data-conversation-id="${convoId}"]`).first(),
    ).toBeVisible();
  });

  test("a second Cmd/Ctrl+K while the palette loads does not cancel it", async ({
    page,
  }) => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    const scripts = await watchCode(page, PALETTE_CODE, released);
    await page.goto("/");
    await waitForBootstrap(page);
    await expect.poll(() => scripts.held).toBeGreaterThan(0);

    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.press("ControlOrMeta+k");
    release();
    const input = page.getByPlaceholder(PALETTE_PLACEHOLDER);
    await expect(input).toBeVisible();

    // Once it is on screen, the shortcut closes it.
    await page.keyboard.press("ControlOrMeta+k");
    await expect(input).toHaveCount(0);
  });

  test("the filter toggle enters advanced-search mode and Back returns to commands", async ({
    page,
  }) => {
    await openWith(page, PALETTE_CODE);

    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByPlaceholder(PALETTE_PLACEHOLDER)).toBeVisible();

    // Slider button → in-place filter mode (enterFilterMode). The popup now
    // carries the `search-dialog` testid and the native filter form renders.
    await page.getByTestId("palette-filter-toggle").click();
    await expect(page.getByTestId("search-dialog")).toBeVisible();
    await expect(page.getByTestId("search-query-input")).toBeVisible();
    await expect(page.getByTestId("search-filter-model")).toBeVisible();

    // Back to commands (exitFilterMode) → the listbox combobox returns.
    await page.getByRole("button", { name: "Back to commands" }).click();
    await expect(page.getByPlaceholder(PALETTE_PLACEHOLDER)).toBeVisible();
    await expect(page.getByTestId("search-dialog")).toHaveCount(0);
  });

  test("the 'Advanced search' action row also enters filter mode", async ({
    page,
  }) => {
    await openWith(page, PALETTE_CODE);

    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByPlaceholder(PALETTE_PLACEHOLDER);
    await expect(input).toBeVisible();

    // Selecting the row whose action carries `entersFilterMode` swaps the
    // palette into filter mode in place (runItem:458-462) rather than closing.
    await input.fill("Advanced search");
    await page.getByRole("option", { name: "Advanced search" }).click();
    await expect(page.getByTestId("search-dialog")).toBeVisible();
    await expect(page.getByTestId("search-query-input")).toBeVisible();
  });
});

test.describe("slash commands popover", () => {
  const SLASH_LISTBOX = "Slash commands";

  test("opens on '/', filters, and picking a command prefills the composer", async ({
    page,
  }) => {
    await openWith(page, POPOVER_CODE);

    const textarea = page.getByTestId("composer-textarea");
    await textarea.click();
    await textarea.fill("/");

    // Popover opens with the full command set.
    const listbox = page.getByRole("listbox", { name: SLASH_LISTBOX });
    await expect(listbox).toBeVisible();
    await expect(page.getByRole("option")).not.toHaveCount(0);

    // Filtering narrows to the matching command (filterCommands).
    await textarea.fill("/sum");
    const summarize = page.getByRole("option", { name: /summarize/i });
    await expect(summarize).toBeVisible();

    // Picking prefills the composer with the command's prompt body and closes.
    await summarize.click();
    await expect(textarea).toHaveValue(/Summarize the following text/);
    await expect(page.getByRole("listbox", { name: SLASH_LISTBOX })).toHaveCount(
      0,
    );
  });

  test("shows the no-match hint for an unknown command", async ({ page }) => {
    await openWith(page, POPOVER_CODE);

    const textarea = page.getByTestId("composer-textarea");
    await textarea.click();
    await textarea.fill("/zzzznope");

    await expect(
      page.getByText("No commands match — keep typing for a regular message."),
    ).toBeVisible();
  });

  test("an outside click dismisses the popover", async ({ page }) => {
    await openWith(page, POPOVER_CODE);

    const textarea = page.getByTestId("composer-textarea");
    await textarea.click();
    await textarea.fill("/");
    await expect(
      page.getByRole("listbox", { name: SLASH_LISTBOX }),
    ).toBeVisible();

    // A pointerdown outside the popup AND its composer anchor closes it
    // (slash-commands-popover.tsx:91-104). Click high in the thread area, well
    // clear of the bottom-pinned composer capsule.
    await page.mouse.click(400, 180);
    await expect(
      page.getByRole("listbox", { name: SLASH_LISTBOX }),
    ).toHaveCount(0);
  });
});
