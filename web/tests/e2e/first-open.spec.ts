// First-open behaviour after overlays, Settings, the command palette and
// Streamdown left the welcome load. A click, key, deep link or Back that
// arrives before those chunks finish must still open, close and restore
// focus on the first try.

import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, reloadIntoConversation, waitForBootstrap } from "./helpers";

async function delayLateScripts(page: Page, delayMs: number): Promise<void> {
  const initial = new Set<string>();
  let armed = false;
  page.on("request", (request) => {
    if (!armed && request.resourceType() === "script") {
      initial.add(request.url());
    }
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (
      armed &&
      request.resourceType() === "script" &&
      !initial.has(request.url())
    ) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    await route.continue();
  });
  await page.goto("/");
  await waitForBootstrap(page);
  armed = true;
}

test.describe("first open of lazy surfaces", () => {
  test("welcome load does not download Streamdown", async ({ page }) => {
    // Production first-load JS is gated by `pnpm check:bundle`, which reads
    // the built HTML of `/`. Dev and coverage servers concatenate modules
    // differently, so this test checks the welcome surface itself: no
    // markdown body and no Streamdown chrome before a message exists.
    await page.goto("/");
    await waitForBootstrap(page);
    await expect(page.locator(".chat-md")).toHaveCount(0);
    await expect(
      page.locator('[data-streamdown="code-block-header"]'),
    ).toHaveCount(0);
  });

  test("chat menu opens on the first click, Escape returns focus", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const trigger = page.getByRole("button", { name: "Chat menu" });
    await trigger.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("chat menu opens from the keyboard on the first try", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const trigger = page.getByRole("button", { name: "Chat menu" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test("a delayed overlay chunk still opens the chat menu from the first click", async ({
    page,
  }) => {
    await delayLateScripts(page, 700);
    const trigger = page.getByRole("button", { name: "Chat menu" });
    await trigger.click();
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test("command palette opens from the first keyboard summon and Back closes it", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const chatUrl = page.url();
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByPlaceholder("Search actions & chats…")).toBeVisible();
    await page.goBack();
    await expect(page.getByPlaceholder("Search actions & chats…")).toHaveCount(0);
    await expect(page).toHaveURL(chatUrl);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("settings deep link opens on first load and Back stays on the chat", async ({
    page,
  }) => {
    await page.goto("/?action=settings");
    await waitForBootstrap(page);
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expect(page).not.toHaveURL(/action=settings/);
    await page.goBack();
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("opening a chat that already has markdown does not flash source", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const created = page.waitForResponse(
      (response) =>
        response.url() === `${BE_URL}/api/conversations` &&
        response.request().method() === "POST" &&
        response.status() === 201,
    );
    await page.getByTestId("composer-textarea").fill("RICH_MARKDOWN: first open");
    await page.getByTestId("composer-send").click();
    const conversationId = ((await created).json() as Promise<{ id: string }>).then(
      (body) => body.id,
    );
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });
    await expect(assistant.locator(".chat-md")).toBeVisible();
    await expect(assistant.locator('[data-streamdown="code-block-header"]')).toBeVisible();

    await reloadIntoConversation(page, await conversationId);
    const reopened = page.getByTestId("assistant-message").last();
    await expect(reopened.locator(".chat-md")).toBeVisible({ timeout: 15_000 });
    await expect(reopened).not.toContainText("```python");
    await expect(
      reopened.locator('[data-streamdown="code-block-header"]'),
    ).toBeVisible();
  });
});
