// "Answered without live sources" follows the new rule only in the glass UI.
// Flag-off still shows the line whenever search was on and no sources arrived.

import { expect, test, type Page } from "./coverage-fixture";

import { disableGlass, enableGlass, gotoWithGlass } from "./glass-helpers";
import {
  modelModeTrigger,
  reloadIntoConversation,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function setWebSearch(page: Page, on: boolean): Promise<void> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  const checked = (await toggle.getAttribute("aria-checked")) === "true";
  if (checked !== on) await toggle.click();
  await page.keyboard.press("Escape");
}

async function send(page: Page, text: string): Promise<void> {
  await page.getByTestId("composer-textarea").fill(text);
  await page.getByTestId("composer-send").click();
  await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
}

async function enableCompare(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByPlaceholder("Search actions & chats…");
  await expect(input).toBeVisible();
  await input.fill("Compare");
  await page.getByRole("option", { name: "Compare models" }).click();
  await expect(page.getByTestId("compare-tier-bar")).toBeVisible();
}

test("glass hides the ungrounded line when search was on but never ran", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await send(page, "NO_SEARCH: answer from memory");
  await expect(page.getByTestId("ungrounded-marker")).toHaveCount(0);
  await expect(page.getByTestId("sources-panel")).toHaveCount(0);
});

test("glass shows the ungrounded line when a search ran and found nothing", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await send(page, "FAIL_SEARCH: backend down");
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant.getByTestId("ungrounded-marker")).toBeVisible();
  await expect(assistant.getByTestId("ungrounded-marker")).toHaveText(
    "Answered without live sources.",
  );

  const conversationId = await page
    .locator("[data-conversation-id]")
    .first()
    .getAttribute("data-conversation-id");
  expect(conversationId).toBeTruthy();
  if (!conversationId) throw new Error("missing conversation id");
  await reloadIntoConversation(page, conversationId);
  await expect(
    page.getByTestId("assistant-message").last().getByTestId("ungrounded-marker"),
  ).toBeVisible();
});

test("flag-off still shows the ungrounded line when search was on and unused", async ({
  page,
}) => {
  await disableGlass(page);
  await page.goto("/");
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await send(page, "NO_SEARCH: answer from memory");
  await expect(page.getByTestId("ungrounded-marker")).toBeVisible();
});

test("glass Compare judges the ungrounded line on each side", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await setWebSearch(page, true);
  await enableCompare(page);

  await page.route("**/api/conversations/*/messages", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    await route.continue({
      postData: JSON.stringify({ ...body, webSearch: true }),
    });
  });

  await page.getByTestId("composer-textarea").fill("NO_SEARCH: compare unused");
  await page.getByTestId("composer-send").click();
  const columns = page.getByTestId("compare-column");
  await expect(columns).toHaveCount(2);
  await expect(columns.nth(0).getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
  await expect(columns.nth(1).getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
  await expect(columns.nth(0).getByTestId("ungrounded-marker")).toHaveCount(0);
  await expect(columns.nth(1).getByTestId("ungrounded-marker")).toHaveCount(0);

  await page.getByTestId("composer-textarea").fill("FAIL_SEARCH: compare failed");
  await page.getByTestId("composer-send").click();
  await expect(columns).toHaveCount(4);
  await expect(columns.nth(2).getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
  await expect(columns.nth(3).getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 15_000 },
  );
  await expect(columns.nth(0).getByTestId("ungrounded-marker")).toHaveCount(0);
  await expect(columns.nth(1).getByTestId("ungrounded-marker")).toHaveCount(0);
  await expect(columns.nth(2).getByTestId("ungrounded-marker")).toBeVisible();
  await expect(columns.nth(3).getByTestId("ungrounded-marker")).toBeVisible();
});
