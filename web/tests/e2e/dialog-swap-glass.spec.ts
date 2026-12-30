// A dialog opened before its glass code arrives stays in the current version
// until it closes. A swap under the person would drop what they typed.

import { expect, test, type Page } from "./coverage-fixture";
import { gotoWithGlass, holdScript } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

const mount = (page: Page, name: string) =>
  page.locator(`[data-glass-mount="${name}"]`);

test.describe("glass code that arrives under an open dialog", () => {
  test("Settings keeps the page and the typed text", async ({ page }) => {
    const release = await holdScript(page, "settings-dialog-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const openSettings = async () => {
      await page.getByRole("button", { name: "Account menu" }).click();
      await page.getByRole("menuitem", { name: "Settings" }).click();
    };

    await openSettings();
    await page.getByTestId("open-memory-button").click();
    await page.getByTestId("memory-enabled-switch").click();
    const draft = page.getByTestId("memory-add-input");
    await draft.fill("I am a pilot.");
    await release();
    await expect(draft).toHaveValue("I am a pilot.");

    await draft.fill("");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await openSettings();
    await expect(mount(page, "settings-dialog-glass")).toBeAttached();
  });

  test("the command palette keeps the typed text", async ({ page }) => {
    const release = await holdScript(page, "command-palette-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByPlaceholder("Search actions & chats…");
    await input.fill("peregrine");
    await release();
    await expect(input).toHaveValue("peregrine");
    await expect(mount(page, "command-palette-glass")).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+k");
    await expect(input).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(mount(page, "command-palette-glass")).toBeAttached();
  });

  test("an open Share dialog is not replaced", async ({ page }) => {
    const release = await holdScript(page, "share-dialog-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    // Only a chat with a turn in it can be shared.
    await page.getByTestId("composer-textarea").fill("hello");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );
    const share = page.getByRole("button", { name: "Share chat" });

    await share.click();
    const heading = page.getByRole("heading", { name: "Share chat" });
    await expect(heading).toBeVisible();
    await release();
    await expect(heading).toBeVisible();
    await expect(mount(page, "share-dialog-glass")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await share.click();
    await expect(mount(page, "share-dialog-glass")).toBeAttached();
  });
});
