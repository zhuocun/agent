// Guest Deep Research is unavailable, with a sign-in path. Signing in is
// enough: a free account can use the toggle. The current UI shows it in the
// model picker. The glass UI shares one sign-in row with Web Search in the
// composer's plus menu.

import { expect, test, type Page } from "./coverage-fixture";

import { enableGlass, gotoWithGlass } from "./glass-helpers";
import {
  BE_URL,
  modelModeTrigger,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function expectGuestResearchRow(page: Page): Promise<void> {
  await modelModeTrigger(page).click();
  await expect(page.getByTestId("deep-research-toggle")).toHaveCount(0);
  const guestRow = page.getByTestId("deep-research-guest");
  await expect(guestRow).toBeVisible({ timeout: 5_000 });
  await expect(guestRow).toContainText("Unavailable");
  await expect(guestRow).toContainText("Sign in to use Deep Research.");
  await expect(guestRow).not.toContainText("Pro");
  await expect(guestRow).not.toContainText("API key");
}

test.describe("guest Deep Research", () => {
  test("a guest sees Deep Research as unavailable and can sign in to use it", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    const bootstrap = await page.request.get(`${BE_URL}/api/bootstrap`);
    expect(bootstrap.ok()).toBe(true);
    const body = (await bootstrap.json()) as {
      agenticEnabled?: boolean;
      deepResearchAvailable?: boolean;
      deepResearchUnavailableReason?: string | null;
    };
    expect(body.agenticEnabled).toBe(true);
    expect(body.deepResearchAvailable).toBe(false);
    expect(body.deepResearchUnavailableReason).toBe("guest");

    await expectGuestResearchRow(page);
    await page.getByTestId("deep-research-guest").click();

    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await page.getByRole("button", { name: "Create an account" }).click();
    const email = `guest-research-${Date.now()}@example.com`;
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("supersecret");
    const bootstrapRefresh = page.waitForResponse(
      (response) =>
        response.url().includes("/api/bootstrap") &&
        response.request().method() === "GET" &&
        response.ok(),
    );
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await bootstrapRefresh;

    await expect(page.getByRole("heading", { name: "Create account" })).toHaveCount(
      0,
      { timeout: 10_000 },
    );
    await waitForBootstrap(page);

    const after = await page.request.get(`${BE_URL}/api/bootstrap`);
    const afterBody = (await after.json()) as {
      deepResearchAvailable?: boolean;
      deepResearchUnavailableReason?: string | null;
      account?: { planLabel?: string };
    };
    expect(afterBody.deepResearchAvailable).toBe(true);
    expect(afterBody.deepResearchUnavailableReason).toBeNull();
    expect(afterBody.account?.planLabel).toBe("Free");

    await modelModeTrigger(page).click();
    const toggle = page.getByTestId("deep-research-toggle");
    await expect(toggle).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("deep-research-guest")).toHaveCount(0);
  });

  test("the glass plus menu tells a guest to sign in for Deep Research", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);

    await page.getByTestId("composer-more-actions").click();
    await expect(page.getByTestId("deep-research-toggle")).toHaveCount(0);
    const guestRow = page.getByTestId("tools-sign-in");
    await expect(guestRow).toBeVisible({ timeout: 5_000 });
    await expect(guestRow).toContainText("Web Search and Deep Research");
    await expect(guestRow).toContainText("Sign in to use them.");
    await expect(guestRow).not.toContainText("Pro");
    await expect(guestRow).not.toContainText("API key");

    await guestRow.click();
    const dialog = page.getByRole("dialog", { name: "Account" });
    await expect(dialog).toContainText(
      "Sign in to use Web Search and Deep Research.",
    );
    await expect(dialog.getByRole("radio", { name: "Sign In" })).toBeChecked();
  });

  test("signing in from the account menu also restores the Deep Research toggle", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await modelModeTrigger(page).click();
    await expect(page.getByTestId("deep-research-toggle")).toBeVisible({
      timeout: 5_000,
    });
    await expect(page.getByTestId("deep-research-guest")).toHaveCount(0);
  });
});
