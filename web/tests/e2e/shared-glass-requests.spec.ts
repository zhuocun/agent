import { expect, test, type Page } from "./coverage-fixture";

import {
  disableGlass,
  enableGlass,
  gotoWithGlass,
} from "./glass-helpers";
import { signInAsNewAccount, waitForBootstrap } from "./helpers";

async function sendAndFinish(page: Page, text: string) {
  const field = page.getByTestId("composer-textarea");
  await field.fill(text);
  await page.getByTestId("composer-send").click();
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toBeVisible({ timeout: 15_000 });
  await expect(assistant).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
}

test("flag on passes the median finished-answer cost after a reply", async ({
  page,
}) => {
  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await expect(page.locator("[data-usual-cost-usd]")).toHaveAttribute(
    "data-usual-cost-usd",
    "",
  );
  await sendAndFinish(page, "usual cost first answer");
  await expect
    .poll(async () =>
      page.locator("[data-usual-cost-usd]").getAttribute("data-usual-cost-usd"),
    )
    .not.toBe("");
  const first = Number(
    await page.locator("[data-usual-cost-usd]").getAttribute("data-usual-cost-usd"),
  );
  expect(Number.isFinite(first)).toBe(true);

  await page.getByTestId("sidebar-new-chat").click();
  await sendAndFinish(page, "usual cost second answer");
  await expect
    .poll(async () =>
      page.locator("[data-usual-cost-usd]").getAttribute("data-usual-cost-usd"),
    )
    .not.toBe("");
});

test("flag off keeps the previous bootstrap failure page", async ({ page }) => {
  await disableGlass(page);
  await page.goto("/");
  await waitForBootstrap(page);
  await page.route("**/api/bootstrap", (route) => route.abort("failed"));
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText("Couldn't Load Your Chats")).toHaveCount(0);
  await expect(page.getByTestId("composer-textarea")).toHaveCount(0);
});

test("flag on keeps the shell when the chat list fails to load", async ({
  page,
}) => {
  await page.goto("/");
  await waitForBootstrap(page);
  await signInAsNewAccount(page);
  await page.getByTestId("composer-textarea").fill("failed list draft");
  await expect
    .poll(async () =>
      page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
    )
    .toBe("failed list draft");
  const greeting =
    (await page.locator("[data-preboot-greeting]").textContent()) ?? "";
  const name = greeting.replace(/^Got an idea, /, "").replace(/\?$/, "");

  await enableGlass(page);
  await page.route("**/api/bootstrap", (route) => route.abort("failed"));
  await page.goto("/?glass=1", { waitUntil: "commit" });
  await expect(page.getByText("Couldn't Load Your Chats")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "Try Again" })).toBeVisible();
  await expect(page.getByTestId("composer-textarea")).toBeVisible();
  await expect(page.getByTestId("sidebar-new-chat")).toBeVisible();
  await expect(page.getByText(name, { exact: false })).toHaveCount(0);
  await expect(page.getByText("failed list draft", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByTestId("composer-textarea")).toHaveValue("");

  // Seeing the message does not show that the retry has run, so wait for its
  // request to fail before letting the next one through.
  const retryFailed = page.waitForEvent("requestfailed", (request) =>
    request.url().includes("/api/bootstrap"),
  );
  await page.getByRole("button", { name: "Try Again" }).click();
  await retryFailed;
  await expect(page.getByText("Couldn't Load Your Chats")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "Try Again" })).toBeVisible();

  await page.unroute("**/api/bootstrap");
  await page.getByRole("button", { name: "Try Again" }).click();
  await waitForBootstrap(page);
  await expect(page.getByText("Couldn't Load Your Chats")).toHaveCount(0);
});

async function expectFailedListFallback(page: Page): Promise<void> {
  await expect(page.getByText("Couldn't Load Your Chats")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "Try Again" })).toBeVisible();
  await expect(page.getByText("No chats yet")).toHaveCount(0);
  await expect(page.getByTestId("composer-textarea")).toBeVisible();
  await expect(page.getByTestId("sidebar-new-chat")).toBeVisible();
}

test("flag on shows list failure while sidebar glass is held", async ({
  page,
}) => {
  let releaseSidebar: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    releaseSidebar = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().url().includes("sidebar-glass")) {
      await held;
    }
    await route.continue();
  });
  await enableGlass(page);
  await page.route("**/api/bootstrap", (route) => route.abort("failed"));
  await page.goto("/?glass=1", { waitUntil: "commit" });
  await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toHaveCount(0);
  await expectFailedListFallback(page);

  releaseSidebar?.();
  await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
    timeout: 15_000,
  });
  await expectFailedListFallback(page);
  await expect(page.getByText("Couldn't Load Your Chats")).toHaveCount(1);

  await page.unroute("**/api/bootstrap");
  await page.getByRole("button", { name: "Try Again" }).click();
  await waitForBootstrap(page);
  await expect(page.getByText("Couldn't Load Your Chats")).toHaveCount(0);
});

test("flag on shows list failure when sidebar glass is aborted", async ({
  page,
}) => {
  await page.route("**/*", async (route) => {
    if (route.request().url().includes("sidebar-glass")) {
      await route.abort();
      return;
    }
    await route.continue();
  });
  await enableGlass(page);
  await page.route("**/api/bootstrap", (route) => route.abort("failed"));
  await page.goto("/?glass=1", { waitUntil: "commit" });
  await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toHaveCount(0);
  await expectFailedListFallback(page);

  await page.getByRole("button", { name: "Try Again" }).click();
  await expectFailedListFallback(page);

  await page.unroute("**/api/bootstrap");
  await page.getByRole("button", { name: "Try Again" }).click();
  await waitForBootstrap(page);
  await expect(page.getByText("Couldn't Load Your Chats")).toHaveCount(0);
});
