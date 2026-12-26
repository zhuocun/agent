import type { ModelTier, ModelTierId, ProviderDataPolicy } from "@/lib/types";

const DEEPSEEK_DATA_POLICY = {
  trainsOnData: true,
  trainingDefault: "opt_out",
  dataResidency: "China",
  retentionDays: null,
  zeroDataRetentionAvailable: false,
  policyLabel: "May train unless opted out; China data residency",
} satisfies ProviderDataPolicy;

// Capability tiers shown in the picker — never raw model IDs.
// Hints are sourced from the registry; values here are mock.
// Auto leads because it is the default for new users; its
// speed/cost/context hints are "auto" because the router resolves to a
// concrete tier per turn, and a single hint would mislead.
export const MODEL_TIERS: ModelTier[] = [
  {
    id: "auto",
    label: "Auto",
    description: "Match the right model to the question.",
    speedHint: "balanced",
    costHint: "medium",
    contextHint: "auto",
    modelLabel: "", // varies per message via the router
    supportsWebSearch: true,
    supportsAttachments: false,
    supportsVision: false,
    // Auto has no single served model, so no single price — the estimate UI
    // shows "unavailable for Auto" rather than a misleading number.
    listPriceInPerM: 0,
    listPriceOutPerM: 0,
    providerId: "deepseek",
    providerLabel: "DeepSeek",
    providerRouteStatus: "available",
    defaultRouteEligible: true,
    dataPolicy: DEEPSEEK_DATA_POLICY,
  },
  {
    id: "fast",
    label: "Fast",
    description: "Quick answers with thinking off, unless you raise effort.",
    speedHint: "fastest",
    costHint: "lowest",
    contextHint: "1M",
    modelLabel: "DeepSeek V4.1 Flash",
    supportsWebSearch: true,
    supportsAttachments: false,
    supportsVision: false,
    listPriceInPerM: 0.15,
    listPriceOutPerM: 0.6,
    providerId: "deepseek",
    providerLabel: "DeepSeek",
    providerRouteStatus: "available",
    defaultRouteEligible: true,
    dataPolicy: DEEPSEEK_DATA_POLICY,
  },
  {
    id: "smart",
    label: "Smart",
    description: "Balanced answers with high thinking effort.",
    speedHint: "balanced",
    costHint: "medium",
    contextHint: "1M",
    modelLabel: "DeepSeek V4.1 Flash",
    supportsWebSearch: true,
    supportsAttachments: false,
    supportsVision: false,
    listPriceInPerM: 0.15,
    listPriceOutPerM: 0.6,
    providerId: "deepseek",
    providerLabel: "DeepSeek",
    providerRouteStatus: "available",
    defaultRouteEligible: true,
    dataPolicy: DEEPSEEK_DATA_POLICY,
  },
  {
    id: "pro",
    label: "Pro",
    description: "Same Flash model as Smart, with maximum thinking effort.",
    speedHint: "slow",
    costHint: "high",
    contextHint: "1M",
    modelLabel: "DeepSeek V4.1 Flash",
    supportsWebSearch: true,
    supportsAttachments: false,
    supportsVision: false,
    listPriceInPerM: 0.15,
    listPriceOutPerM: 0.6,
    providerId: "deepseek",
    providerLabel: "DeepSeek",
    providerRouteStatus: "available",
    defaultRouteEligible: true,
    dataPolicy: DEEPSEEK_DATA_POLICY,
  },
];

export const MODEL_TIERS_BY_ID: Record<ModelTierId, ModelTier> = Object.fromEntries(
  MODEL_TIERS.map((t) => [t.id, t]),
) as Record<ModelTierId, ModelTier>;
