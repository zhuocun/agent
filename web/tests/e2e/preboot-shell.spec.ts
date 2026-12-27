import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";
import { disableGlass, enableGlass, gotoWithGlass } from "./glass-helpers";

async function holdLoad(page: Page): Promise<() => void> {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/bootstrap", async (route) => {
    await held;
    await route.continue();
  });
  await page.route("**/_next/static/chunks/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 8000));
    await route.continue();
  });
  return () => release?.();
}

test.describe("preboot welcome shell", () => {
  test("server HTML includes the composer placeholder and starts one bootstrap", async ({
    page,
    request,
  }) => {
    const html = await request.get("/");
    expect(html.ok()).toBeTruthy();
    const body = await html.text();
    expect(body).toContain("Message Olune");
    expect(body).toContain("Got an idea?");
    expect(body).not.toContain("Loading Olune");
    expect(body).not.toContain("Explain a concept, simply");
    const glassBoot = body.indexOf('id="olune-glass-flag"');
    const firstStylesheet = body.indexOf('rel="stylesheet"');
    expect(glassBoot).toBeGreaterThan(-1);
    expect(firstStylesheet).toBeGreaterThan(-1);
    expect(glassBoot).toBeLessThan(firstStylesheet);

    const bootstraps: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "GET" && req.url().includes("/api/bootstrap")) {
        bootstraps.push(req.url());
      }
    });
    await page.goto("/");
    await waitForBootstrap(page);
    expect(bootstraps).toHaveLength(1);
  });

  test("first paint shows the resting composer and keeps typed text through takeover", async ({
    page,
  }) => {
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-app-ready", "");
    await expect(
      page.getByRole("list", { name: "Suggested prompts" }).getByRole("button"),
    ).toHaveCount(0);
    await expect(page.getByText("Explain a concept, simply")).toHaveCount(0);

    const send = page.getByTestId("composer-send");
    await expect(send).toBeDisabled();
    await expect(send).not.toHaveClass(/bg-brand-fill/);
    await expect(page.getByTestId("composer-more-actions")).toBeDisabled();
    const picker = page.locator('[data-testid="model-mode-trigger"]:visible');
    await expect(picker).toBeDisabled();
    await expect(picker).toContainText("Auto");

    await field.click();
    await field.pressSequentially("Keep this draft while scripts wait", { delay: 5 });
    await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      area.setSelectionRange(5, 9);
    });
    await send.click({ force: true });
    await field.press("Enter");
    await expect(field).toHaveValue("Keep this draft while scripts wait");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);

    const greeting = page.locator("[data-preboot-greeting]");
    const greetingText = await greeting.textContent();
    const greetingBox = await greeting.boundingBox();

    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("Keep this draft while scripts wait");
    await expect(field).toBeFocused();
    const selection = await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      return [area.selectionStart, area.selectionEnd];
    });
    expect(selection).toEqual([5, 9]);
    await expect(greeting).toHaveText(greetingText ?? "");
    const after = await greeting.boundingBox();
    expect(after?.y).toBe(greetingBox?.y);
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
  });

  test("Enter before ready does not add a line, Shift+Enter does, and IME Enter is left alone", async ({
    page,
  }) => {
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    const field = page.getByTestId("composer-textarea");
    await expect(field).toBeVisible();
    await field.click();
    await field.pressSequentially("hello");
    await field.press("Enter");
    await expect(field).toHaveValue("hello");
    await field.press("Shift+Enter");
    await expect(field).toHaveValue("hello\n");
    await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      area.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
          isComposing: true,
        }),
      );
    });
    await expect(field).toHaveValue("hello\n");
    release();
    await waitForBootstrap(page);
    await expect(field).toHaveValue("hello\n");
  });

  test("a returning visitor with stored chats does not see the first-run welcome or No chats yet", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("A saved chat");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text")).toContainText("A saved chat");
    await expect(page.getByTestId("assistant-message").first()).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "New chat" }).first().click();
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.getByRole("button", { name: /Connect your API key/ })).toBeHidden();
    await expect(page.getByText("No chats yet")).toBeHidden();
    const greeting = page.locator("[data-preboot-greeting]");
    const before = await greeting.boundingBox();
    release();
    await waitForBootstrap(page);
    const after = await greeting.boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
  });

  test("temporary-by-default is shown from stored state before bootstrap", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "olune.preboot",
        JSON.stringify({
          hasChats: false,
          temporary: true,
          greetingName: null,
          accountName: "Guest",
        }),
      );
    });
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    release();
    await waitForBootstrap(page);
  });

  test("a saved draft is in the composer on the first painted frame", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("olune.prebootDraft", "Saved before reload");
    });
    const release = await holdLoad(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Saved before reload",
    );
    release();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Saved before reload",
    );
  });

  test("flag on shows no example suggestions", async ({ page }) => {
    await enableGlass(page);
    const release = await holdLoad(page);
    await page.goto("/?glass=1", { waitUntil: "commit" });
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
    await expect(page.getByRole("list", { name: "Suggested prompts" })).toBeHidden();
    release();
    await waitForBootstrap(page);
    await expect(page.getByRole("list", { name: "Suggested prompts" })).toBeHidden();
  });

  test("a bootstrap error still offers retry", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/bootstrap", async (route) => {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "INTERNAL",
              severity: "error",
              title: "Server error",
              body: "boom",
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto("/");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Try again" }).click();
    await waitForBootstrap(page);
    expect(calls).toBeGreaterThan(1);
  });

  test("flag off and flag on both paint the welcome composer", async ({
    page,
  }) => {
    await disableGlass(page);
    await page.goto("/");
    await expect(page.getByPlaceholder("Message Olune…")).toBeVisible();
    await waitForBootstrap(page);

    await enableGlass(page);
    await gotoWithGlass(page);
    await expect(page.getByPlaceholder("Message Olune…")).toBeVisible();
    await waitForBootstrap(page);
  });

  test("a signed-in reload still reaches the composer", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });
});

test("bootstrap helper still talks to the API origin", async ({ page }) => {
  const response = page.waitForResponse(
    (r) => r.url() === `${BE_URL}/api/bootstrap` && r.request().method() === "GET",
  );
  await page.goto("/");
  expect((await response).status()).toBe(200);
});
