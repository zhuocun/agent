// Guest web search is unavailable, with a sign-in path. Creating an account
// makes the toggle available without a manual reload and keeps the saved
// preference.

import { expect, test } from "./coverage-fixture";

import {
  BE_URL,
  modelModeTrigger,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

test.describe("guest web search", () => {
  test("a guest sees Web search as unavailable and can sign in to use it", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    const bootstrap = await page.request.get(`${BE_URL}/api/bootstrap`);
    expect(bootstrap.ok()).toBe(true);
    const body = (await bootstrap.json()) as {
      webSearchAvailable?: boolean;
      webSearchUnavailableReason?: string | null;
      preferences?: { webSearchDefault?: boolean };
    };
    expect(body.webSearchAvailable).toBe(false);
    expect(body.webSearchUnavailableReason).toBe("guest");

    const saved = body.preferences as Record<string, unknown>;
    const putPrefs = await page.request.put(`${BE_URL}/api/preferences`, {
      data: {
        defaultTierId: saved.defaultTierId,
        temporaryByDefault: saved.temporaryByDefault,
        trainingOptIn: saved.trainingOptIn,
        sendOnEnter: saved.sendOnEnter,
        autoExpandReasoning: saved.autoExpandReasoning,
        webSearchDefault: true,
      },
    });
    expect(putPrefs.ok()).toBe(true);

    await modelModeTrigger(page).click();
    await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);
    const guestRow = page.getByTestId("web-search-guest");
    await expect(guestRow).toBeVisible({ timeout: 5_000 });
    await expect(guestRow).toContainText("Unavailable");
    await expect(guestRow).toContainText("Sign in to search");
    await guestRow.click();

    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await page.getByRole("button", { name: "Create an account" }).click();
    const email = `guest-search-${Date.now()}@example.com`;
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
      webSearchAvailable?: boolean;
      webSearchUnavailableReason?: string | null;
      preferences?: { webSearchDefault?: boolean };
    };
    expect(afterBody.webSearchAvailable).toBe(true);
    expect(afterBody.webSearchUnavailableReason).toBeNull();
    expect(afterBody.preferences?.webSearchDefault).toBe(true);

    await modelModeTrigger(page).click();
    const toggle = page.getByTestId("web-search-toggle");
    await expect(toggle).toBeVisible({ timeout: 5_000 });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
  });

  test("signing in from the account menu also restores the search toggle", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await modelModeTrigger(page).click();
    await expect(page.getByTestId("web-search-toggle")).toBeVisible({
      timeout: 5_000,
    });
    await expect(page.getByTestId("web-search-guest")).toHaveCount(0);
  });
});
