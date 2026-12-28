import { expect, test, type Page } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

// Open another chat and type before its saved draft has been read. Both happen
// in one task, so the read cannot finish in between.
async function openAndType(
  page: Page,
  testId: "sidebar-new-chat" | "sidebar-conversation-link",
  text: string,
): Promise<void> {
  await page.evaluate(async ([id, value]) => {
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.click();
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    const field = document.querySelector<HTMLTextAreaElement>(
      '[data-testid="composer-textarea"]',
    )!;
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(field, value);
    field.setSelectionRange(3, 3);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }, [testId, text] as const);
}

async function sendFirstChat(page: Page): Promise<void> {
  await page.getByTestId("composer-textarea").fill("first chat");
  await page.getByTestId("composer-send").click();
  await expect(page.getByTestId("assistant-message").first()).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 20_000 },
  );
}

for (const glass of [false, true]) {
  test.describe(`typing while a chat reads its draft, glass ${glass}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      if (glass) await gotoWithGlass(page);
      else await page.goto("/");
      await waitForBootstrap(page);
      if (glass) {
        await expect(
          page.locator('[data-glass-mount="sidebar-glass"]'),
        ).toBeAttached();
      }
    });

    test("the text is saved", async ({ page }) => {
      await sendFirstChat(page);
      await openAndType(page, "sidebar-new-chat", "typed at once");
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
        )
        .toBe("typed at once");
      await page.reload();
      await waitForBootstrap(page);
      await expect(page.getByTestId("composer-textarea")).toHaveValue(
        "typed at once",
      );
    });

    test("an older chat's draft does not replace the text", async ({
      page,
    }) => {
      await sendFirstChat(page);
      const field = page.getByTestId("composer-textarea");
      await field.fill("saved here");
      await page.getByTestId("sidebar-new-chat").click();
      await expect(field).toHaveValue("");
      await openAndType(page, "sidebar-conversation-link", "typed at once");
      await expect(field).toHaveValue("saved here\ntyped at once");
      await page.reload();
      await waitForBootstrap(page);
      await page.getByTestId("sidebar-conversation-link").click();
      await expect(field).toHaveValue("saved here\ntyped at once");
    });

    test("a stored draft does not replace the text", async ({ page }) => {
      await sendFirstChat(page);
      await page.getByTestId("sidebar-new-chat").click();
      await page.getByTestId("composer-textarea").fill("saved before");
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
        )
        .toBe("saved before");
      await page.getByTestId("sidebar-conversation-link").click();
      await expect(page.getByTestId("composer-textarea")).toHaveValue("");
      await openAndType(page, "sidebar-new-chat", "typed at once");
      const field = page.getByTestId("composer-textarea");
      await expect(field).toHaveValue("saved before\ntyped at once");
      // The caret stays after the third typed character.
      expect(
        await field.evaluate(
          (node) => (node as HTMLTextAreaElement).selectionStart,
        ),
      ).toBe("saved before\n".length + 3);
      await page.reload();
      await waitForBootstrap(page);
      await expect(field).toHaveValue("saved before\ntyped at once");
    });
  });
}
