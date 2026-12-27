import { expect, test, type Page } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import {
  modelModeTrigger,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function composerParts(page: Page) {
  return page.getByTestId("composer-textarea").evaluate((node) => {
    const area = node as HTMLTextAreaElement;
    const card = area.parentElement;
    const send = card?.querySelector('[data-testid="composer-send"]');
    const more = card?.querySelector('[data-testid="composer-more-actions"]');
    const picker = card?.querySelector('[data-testid="model-mode-trigger"]');
    const box = (el: Element | null | undefined) =>
      el instanceof HTMLElement ? el.getBoundingClientRect() : null;
    return {
      textareas: document.querySelectorAll('[data-testid="composer-textarea"]')
        .length,
      placeholder: area.placeholder,
      name: area.getAttribute("aria-label"),
      fontSize: getComputedStyle(area).fontSize,
      sendLeft: box(send)?.left ?? 0,
      moreLeft: box(more)?.left ?? 0,
      pickerLeft: box(picker)?.left ?? 0,
      sendRight: box(send)?.right ?? 0,
      cardRight: card?.getBoundingClientRect().right ?? 0,
    };
  });
}

test.describe("glass composer", () => {
  test("phone row puts Send on the right and keeps one textarea", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await expect(page.locator('[data-glass-mount="composer-glass"]')).toHaveCount(
      1,
    );

    const field = page.getByTestId("composer-textarea");
    await field.click();
    await field.fill("phone row");
    const parts = await composerParts(page);
    expect(parts.textareas).toBe(1);
    expect(parts.placeholder).toBe("Message Glassbell");
    expect(parts.name).toBe("Message Glassbell");
    expect(Number.parseFloat(parts.fontSize)).toBeGreaterThanOrEqual(16);
    const more = await page.getByTestId("composer-more-actions").boundingBox();
    const picker = await modelModeTrigger(page).boundingBox();
    const send = await page.getByTestId("composer-send").boundingBox();
    expect(more && picker && send).toBeTruthy();
    expect(more!.x).toBeLessThan(picker!.x);
    expect(picker!.x).toBeLessThan(send!.x);
    expect(send!.x + send!.width).toBeGreaterThan(300);
  });

  test("slash list opens inside the composer and Escape keeps the text", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("/");
    const list = page.getByRole("listbox", { name: "Commands" });
    await expect(list).toBeVisible();
    await expect(page.locator('[data-glass-mount="slash-commands-popover-glass"]')).toHaveCount(1);
    await expect(list.getByRole("option").first()).toContainText("/summarize");
    await field.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(field).toHaveValue("/");
  });

  test("choosing a template inserts its body", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await page.getByTestId("open-templates-button").click();
    const dialog = page.getByTestId("template-dialog");
    await dialog.getByTestId("template-add-title").fill("Standup update");
    await dialog
      .getByTestId("template-add-body")
      .fill("Write a standup update about {{project}}.");
    await dialog.getByTestId("template-add-button").click();
    await expect(dialog.getByText("Standup update", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    const discard = page.getByRole("button", { name: "Discard Changes" });
    if (await discard.isVisible()) await discard.click();
    await expect(page.getByTestId("template-dialog")).toHaveCount(0);

    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId("composer-templates").click();
    const picker = page.getByTestId("template-picker");
    await expect(picker).toBeVisible();
    await expect(page.getByRole("heading", { name: "Use a Template" })).toBeVisible();
    await picker.getByTestId("template-picker-option").click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Write a standup update about {{project}}.",
    );
  });

  test("globe appears for a signed-in chat and guests see none", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-search-toggle")).toHaveCount(0);

    await signInAsNewAccount(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("keep writing");
    const globe = page.getByTestId("composer-search-toggle");
    await expect(globe).toBeVisible();
    await expect(globe).toHaveAttribute(
      "aria-label",
      "Web Search on. Turn off for this chat.",
    );
    await globe.click();
    await expect(page.getByTestId("composer-search-toggle")).toHaveAttribute(
      "aria-label",
      /Search Off for this chat\. Turn on\.|Web Search off\. Turn on for this chat\./,
    );
  });

  test("running token estimate stays hidden until the usual cost is real", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("cost line");
    await expect(page.getByTestId("cost-estimate")).toBeHidden();
  });

  test("plus menu offers search and tools, and guests get one sign-in row", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-more-actions").click();
    await expect(page.getByTestId("tools-sign-in")).toBeVisible();
    await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);
    await expect(page.getByTestId("deep-research-toggle")).toHaveCount(0);
    await expect(page.getByTestId("json-mode-toggle")).toBeVisible();
    await page.keyboard.press("Escape");

    await signInAsNewAccount(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-more-actions").click();
    await expect(page.getByTestId("web-search-toggle")).toBeVisible();
    await expect(page.getByTestId("deep-research-toggle")).toBeVisible();
    await expect(page.getByTestId("json-mode-toggle")).toBeVisible();
    await expect(page.getByTestId("tools-sign-in")).toHaveCount(0);
    await page.getByTestId("web-search-toggle").click();
    await page.getByTestId("composer-textarea").fill("search off");
    await expect(page.getByTestId("composer-search-toggle")).toHaveAttribute(
      "aria-label",
      /Search Off for this chat\. Turn on\.|Web Search off\. Turn on for this chat\./,
    );
  });

  test("wide new chat places the live composer in the welcome hole", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const hole = page.locator(".g-welcome-hole");
    if ((await hole.count()) === 0) return;
    await expect(hole).toBeVisible();
    const field = page.getByTestId("composer-textarea");
    await expect(field).toHaveCount(1);
    const holeBox = await hole.boundingBox();
    const cardBox = await field.evaluate((node) => {
      const card = node.parentElement;
      return card ? card.getBoundingClientRect().toJSON() : null;
    });
    const notice = page.getByTestId("ai-interaction-disclosure");
    await expect(notice).toBeVisible();
    const noticeBox = await notice.boundingBox();
    expect(holeBox && cardBox && noticeBox).toBeTruthy();
    expect(Math.abs(cardBox!.top - holeBox!.y)).toBeLessThan(24);
    expect(cardBox!.bottom).toBeLessThan(noticeBox!.y);
    await field.fill("leave home");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await expect(field).toHaveCount(1);
    await expect
      .poll(async () =>
        field.evaluate((node) => {
          const card = node.parentElement;
          return card ? card.getBoundingClientRect().bottom : 0;
        }),
      )
      .toBeGreaterThan(700);
  });

  test("first load keeps Send disabled until the app is ready", async ({
    page,
  }) => {
    await page.route("**/api/bootstrap", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await gotoWithGlass(page, "/");
    const send = page.getByTestId("composer-send");
    await expect(send).toBeVisible();
    await expect(send).toBeDisabled();
    await expect(page.getByTestId("composer-textarea")).toHaveCount(1);
    await waitForBootstrap(page);
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "");
  });
});
