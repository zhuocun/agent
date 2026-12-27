// When the selected provider cannot search, the glass chat keeps its choice.

import { expect, test } from "./coverage-fixture";

import { enableGlass, gotoWithGlass } from "./glass-helpers";
import { BE_URL, modelModeTrigger, waitForBootstrap } from "./helpers";

const DATA_POLICY = {
  trainsOnData: false,
  trainingDefault: "never",
  dataResidency: "US",
  retentionDays: 30,
  zeroDataRetentionAvailable: true,
  policyLabel: "Test policy",
};

function tier() {
  return {
    id: "fast",
    label: "Fast",
    description: "Fast tier",
    speedHint: "fastest",
    costHint: "lowest",
    contextHint: "1M",
    modelLabel: "DeepSeek V4 Flash",
    supportsWebSearch: true,
    supportsAttachments: true,
    listPriceInPerM: 0.14,
    listPriceOutPerM: 0.28,
    providerId: "deepseek",
    providerLabel: "DeepSeek",
    providerRouteStatus: "available",
    defaultRouteEligible: true,
    dataPolicy: DATA_POLICY,
    providerOptions: [
      {
        providerId: "deepseek",
        label: "DeepSeek",
        status: "available",
        modelLabel: "DeepSeek V4 Flash",
        supportsWebSearch: true,
        supportsAttachments: true,
        listPriceInPerM: 0.14,
        listPriceOutPerM: 0.28,
        defaultRouteEligible: true,
        dataPolicy: DATA_POLICY,
      },
      {
        providerId: "openai",
        label: "OpenAI",
        status: "available",
        modelLabel: "GPT test",
        supportsWebSearch: false,
        supportsAttachments: false,
        listPriceInPerM: 0.5,
        listPriceOutPerM: 1.5,
        defaultRouteEligible: false,
        dataPolicy: DATA_POLICY,
      },
    ],
  };
}

test("glass keeps the chat search choice when the provider cannot search", async ({
  page,
}) => {
  await page.route(`${BE_URL}/api/bootstrap`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        account: {
          name: "Ada",
          email: "ada@example.com",
          planLabel: "Free",
          byokEnabled: false,
          isAnonymous: false,
        },
        webSearchAvailable: true,
        webSearchUnavailableReason: null,
        preferences: {
          defaultTierId: "fast",
          temporaryByDefault: false,
          trainingOptIn: false,
          sendOnEnter: true,
          autoExpandReasoning: false,
          telemetryEnabled: true,
          customInstructions: "",
          retentionDays: 30,
          keyboardShortcuts: {},
          webSearchDefault: true,
          webSearchChoice: "on",
          defaultProviderId: "deepseek",
        },
        usage: { used: 0, limit: 1000, periodLabel: "this month", isByok: false },
        modelTiers: [tier()],
        suggestions: [],
        conversations: [],
      }),
    });
  });

  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);

  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  await expect(page.getByTestId("web-search-toggle")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("menuitem", { name: /OpenAI/ }).click();
  await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await modelModeTrigger(page).click();
  const deepseek = page.getByText("DeepSeek", { exact: true });
  if (!(await deepseek.isVisible())) {
    await page.getByTestId("picker-advanced").click();
  }
  await expect(deepseek).toBeVisible();
  await deepseek.click();
  await expect(page.getByTestId("web-search-toggle")).toHaveAttribute(
    "aria-checked",
    "true",
  );
});
