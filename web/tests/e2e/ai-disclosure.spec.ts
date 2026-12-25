// AI interaction disclosure on the welcome surface.
//
// A fresh session always shows the note. After that device has recorded that
// the note was shown, a user who already has a conversation does not see it
// again. Clearing the stored flag stands in for an existing user who never
// received the note.

import { expect, test } from "./coverage-fixture";

import { waitForBootstrap } from "./helpers";

const DISCLOSURE = "ai-interaction-disclosure";
const SHOWN_KEY = "olune.ai-disclosure.shown";

test.describe("AI interaction disclosure", () => {
  test("a fresh session shows the note on the welcome surface", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const note = page.getByTestId(DISCLOSURE);
    await expect(note).toBeVisible();
    await expect(note).toHaveAttribute("role", "note");
    await expect(note).toHaveAttribute("aria-label", /.+/);
  });

  test("after the note has been shown, a later new chat hides it", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await expect(page.getByTestId(DISCLOSURE)).toBeVisible();

    await page.getByTestId("composer-textarea").fill("Hello from disclosure");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await expect(page.getByTestId(DISCLOSURE)).toHaveCount(0);

    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByRole("heading", { name: /Got an idea/ })).toBeVisible();
    await expect(page.getByTestId(DISCLOSURE)).toHaveCount(0);
  });

  test("an existing user who has not seen the note sees it once", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("Seed a conversation");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();

    await page.evaluate((key) => {
      window.localStorage.removeItem(key);
    }, SHOWN_KEY);
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByRole("heading", { name: /Got an idea/ })).toBeVisible();

    const note = page.getByTestId(DISCLOSURE);
    await expect(note).toBeVisible();
    await expect(note).toContainText("AI assistant");

    await page.getByTestId("composer-textarea").fill("Seen the disclosure");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();

    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId(DISCLOSURE)).toHaveCount(0);
  });
});
