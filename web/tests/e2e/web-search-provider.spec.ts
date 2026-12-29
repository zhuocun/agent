// When the chosen model's provider cannot search, the glass chat keeps its choice.

import { expect, test } from "./coverage-fixture";

import {
  enableGlass,
  gotoWithGlass,
  revealGlassToolToggle,
} from "./glass-helpers";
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

// The glass picker chooses a model, and the model brings its provider.
function model(
  id: string,
  providerId: string,
  providerLabel: string,
  name: string,
  supportsWebSearch: boolean,
) {
  return {
    id,
    providerId,
    providerLabel,
    name,
    shortName: name,
    requiresAccount: false,
    requiresOwnKey: providerId !== "deepseek",
    available: true,
    efforts: [],
    supportsWebSearch,
    supportsAttachments: true,
    supportsVision: false,
    priceInPerM: 0.14,
    priceOutPerM: 0.28,
    dataPolicy: DATA_POLICY,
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
        models: [
          model("deepseek-flash", "deepseek", "DeepSeek", "V4.1 Flash", true),
          model("gpt-test", "openai", "OpenAI", "GPT test", false),
        ],
        modelDefaults: { defaultModelId: "deepseek-flash" },
        suggestions: [],
        conversations: [],
      }),
    });
  });

  await enableGlass(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);

  // Search lives in the composer's plus menu, the model in the Model picker.
  const chooseModel = async (id: string) => {
    // The current picker's menu, once open, is not swapped for the glass one.
    await expect(
      page.locator('[data-glass-mount="model-mode-picker-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await modelModeTrigger(page).click();
    if (id !== "deepseek-flash") {
      await page.getByTestId("picker-other-models").click();
    }
    await page.getByTestId(`model-option-${id}`).click();
    await expect(page.getByTestId(`model-option-${id}`)).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.keyboard.press("Escape");
    // From Other Models, the first Escape goes back a page.
    if (id !== "deepseek-flash") {
      await expect(page.getByTestId("picker-other-models")).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await expect(page.getByRole("radiogroup", { name: "Model" })).toHaveCount(0);
  };
  const searchToggle = () => revealGlassToolToggle(page, "web-search-toggle");

  await expect(await searchToggle()).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");

  await chooseModel("gpt-test");
  const blocked = await searchToggle();
  await expect(blocked).toBeDisabled();
  await expect(blocked).toHaveAttribute("aria-checked", "false");
  await expect(blocked).toContainText("OpenAI can't search right now");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);

  await chooseModel("deepseek-flash");
  const restored = await searchToggle();
  await expect(restored).toBeEnabled();
  await expect(restored).toHaveAttribute("aria-checked", "true");
});
