// Temporary chat and Compare share the saved-chat monthly budget gate.
// When the budget is spent, both surfaces show the existing over-budget
// copy: "You've reached your usage budget for this period."

import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

const OVER_BUDGET = "You've reached your usage budget for this period.";
// Numeric(12,6) stores six decimal places. A smaller cap rounds to 0, which
// the send gate treats as "no cap".
const TINY_CAP_USD = 0.000001;

async function pickCompareTier(
  page: Page,
  slot: 0 | 1,
  tierLabel: string,
): Promise<void> {
  const slotPicker = page.getByTestId(`compare-slot-${slot}`);
  await slotPicker.getByRole("button").click();
  const option = page
    .locator('[data-slot="dropdown-menu-item"]:visible', { hasText: tierLabel })
    .first();
  await option.click();
  await expect(
    page.locator('[data-slot="dropdown-menu-item"]:visible'),
  ).toHaveCount(0);
}

async function enableCompare(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByPlaceholder("Search actions & chats…");
  await expect(input).toBeVisible();
  await input.fill("Compare");
  await page.getByRole("option", { name: "Compare models" }).click();
  await expect(page.getByTestId("compare-tier-bar")).toBeVisible();
}

async function setTinyMonthlyBudget(page: Page): Promise<void> {
  // The FE talks to the BE origin directly in e2e, so the session cookie
  // lives on BE_URL. A relative `/api/*` request would hit the Next origin
  // and mint a different guest.
  const bootstrap = await page.request.get(`${BE_URL}/api/bootstrap`);
  expect(bootstrap.ok()).toBe(true);
  const body = (await bootstrap.json()) as {
    preferences: {
      defaultTierId: string;
      temporaryByDefault: boolean;
      trainingOptIn: boolean;
      sendOnEnter: boolean;
      autoExpandReasoning: boolean;
      telemetryEnabled: boolean;
      customInstructions: string;
      retentionDays: number | null;
      perConversationBudgetUsd: number | null;
    };
  };
  const prefs = body.preferences;
  const putPrefs = await page.request.put(`${BE_URL}/api/preferences`, {
    data: {
      defaultTierId: prefs.defaultTierId,
      temporaryByDefault: prefs.temporaryByDefault,
      trainingOptIn: prefs.trainingOptIn,
      sendOnEnter: prefs.sendOnEnter,
      autoExpandReasoning: prefs.autoExpandReasoning,
      telemetryEnabled: prefs.telemetryEnabled,
      customInstructions: prefs.customInstructions,
      retentionDays: prefs.retentionDays,
      monthlyBudgetUsd: TINY_CAP_USD,
      perConversationBudgetUsd: prefs.perConversationBudgetUsd,
    },
  });
  expect(putPrefs.status(), await putPrefs.text()).toBe(204);

  const refreshed = await page.request.get(`${BE_URL}/api/bootstrap`);
  expect(refreshed.ok()).toBe(true);
  const refreshedBody = (await refreshed.json()) as {
    preferences: { monthlyBudgetUsd: number | null };
    usage: { effectiveQuotaUsd?: number | null };
  };
  expect(refreshedBody.preferences.monthlyBudgetUsd).toBe(TINY_CAP_USD);
  expect(refreshedBody.usage.effectiveQuotaUsd).toBe(TINY_CAP_USD);

  await page.reload();
  await waitForBootstrap(page);
}

async function spendMonthlyBudget(page: Page): Promise<void> {
  await page.getByTestId("composer-textarea").fill("Spend the monthly budget");
  await page.getByTestId("composer-send").click();
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toHaveAttribute("data-status", "done", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("composer-send-blocked")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("composer-send-blocked")).toContainText(
    OVER_BUDGET,
  );
}

async function expectOverBudgetMessage(page: Page): Promise<void> {
  await expect(page.getByTestId("composer-send-blocked")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("composer-send-blocked")).toContainText(
    OVER_BUDGET,
  );
}

test.describe("temporary and Compare monthly budget", () => {
  test("a spent budget refuses a temporary chat with the existing over-budget message", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await setTinyMonthlyBudget(page);
    await spendMonthlyBudget(page);

    await page.getByRole("button", { name: "Chat menu" }).click();
    await page
      .getByRole("menuitemcheckbox", { name: "Temporary chat" })
      .click();
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();

    await expectOverBudgetMessage(page);
    await page.getByTestId("composer-textarea").fill("Temporary over budget");
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    await expect(page.getByTestId("assistant-message")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-conversation-link")).toHaveCount(1);
  });

  test("a spent budget refuses Compare with the existing over-budget message", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await setTinyMonthlyBudget(page);
    await spendMonthlyBudget(page);

    await enableCompare(page);
    await pickCompareTier(page, 0, "Fast");
    await pickCompareTier(page, 1, "Smart");
    await expectOverBudgetMessage(page);
    await page.getByTestId("composer-textarea").fill("Compare over budget");
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    await expect(
      page.getByTestId("compare-column").getByTestId("assistant-answer"),
    ).toHaveCount(0);
    await expect(page.getByTestId("sidebar-conversation-link")).toHaveCount(1);
  });
});
