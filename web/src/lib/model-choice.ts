// The new UI's model and effort. Kept small: chat-thread imports it, so it is in
// the first load. Wording and layout live in the glass files.

import { createContext } from "react";

import type {
  EffortId,
  ModelDefaults,
  ModelOption,
  ModelTier,
  ModelTierId,
  ReasoningEffortId,
  UserPreferences,
} from "@/lib/types";

export const FLASH_MODEL_ID = "deepseek-flash";
export const V4_PRO_MODEL_ID = "deepseek-v4-pro";

// What a stored tier means. Mirrors `_TIER_CHOICES` in the API.
const TIER_CHOICES: Record<ModelTierId, [string, EffortId]> = {
  auto: [FLASH_MODEL_ID, "high"],
  fast: [FLASH_MODEL_ID, "off"],
  smart: [V4_PRO_MODEL_ID, "high"],
  pro: [FLASH_MODEL_ID, "max"],
};

export interface StoredChoice {
  modelId: string;
  // The effort a stored tier implies, until the person has chosen one.
  heldEffort: EffortId | null;
}

// A default saved as a tier. The server reports a Claude or OpenAI default as
// `auto`, so `named` (bootstrap's model for that default) wins in that case.
export function choiceForTier(
  tier: ModelTierId,
  named?: string | null,
): StoredChoice {
  const [modelId, heldEffort] = TIER_CHOICES[tier];
  if (
    tier === "auto" &&
    named &&
    named !== FLASH_MODEL_ID &&
    named !== V4_PRO_MODEL_ID
  ) {
    return { modelId: named, heldEffort: null };
  }
  return { modelId, heldEffort };
}

export function tierForModel(modelId: string): ModelTierId {
  return modelId === V4_PRO_MODEL_ID ? "smart" : "auto";
}

// The preferences after picking a default model. The tier is the one the server
// will report, so a later save of another setting doesn't undo the pick.
export function withDefaultModel(
  preferences: UserPreferences,
  modelId: string,
): UserPreferences {
  const held = choiceForTier(
    preferences.defaultTierId,
    preferences.defaultModelId,
  ).modelId;
  return {
    ...preferences,
    defaultModelId: modelId,
    defaultTierId:
      modelId === held ? preferences.defaultTierId : tierForModel(modelId),
  };
}

// The older id the API stores an effort under, so a later whole-object save of
// preferences does not read as a different choice.
export function legacyEffort(effort: EffortId): ReasoningEffortId {
  if (effort === "max") return "extended";
  return effort === "high" ? "standard" : "minimal";
}

// The effort a model runs at when the person's is `effort`; null when the model
// has no effort setting.
export function appliedEffort(
  model: ModelOption,
  effort: EffortId,
): EffortId | null {
  if (model.efforts.length === 0) return null;
  if (model.efforts.includes(effort)) return effort;
  return effort === "off" ? "low" : "high";
}

export function canUseModel(model: ModelOption, guest: boolean): boolean {
  if (guest) return !model.requiresAccount;
  return !model.requiresOwnKey || model.available;
}

export function canRead(
  model: ModelOption,
  mediaType: "image" | "pdf" | "text",
): boolean {
  if (!model.supportsAttachments) return false;
  return mediaType !== "image" || model.supportsVision;
}

// A model in the shape the composer, the cost warning and the capability gates
// already read.
export function modelAsTier(model: ModelOption): ModelTier {
  return {
    // Never `auto`: the cost warning reads that as "price unknown".
    id: model.id === V4_PRO_MODEL_ID ? "smart" : "fast",
    label: model.shortName,
    description: "",
    speedHint: "balanced",
    costHint: "medium",
    contextHint: "",
    modelLabel: model.name,
    supportsWebSearch: model.supportsWebSearch,
    supportsAttachments: model.supportsAttachments,
    supportsVision: model.supportsVision,
    listPriceInPerM: model.priceInPerM,
    listPriceOutPerM: model.priceOutPerM,
    providerId: model.providerId,
    providerLabel: model.providerLabel,
    providerRouteStatus: model.available ? "available" : "unavailable",
    defaultRouteEligible: true,
    providerOptions: [],
    dataPolicy: model.dataPolicy ?? null,
  };
}

export interface ModelChoice {
  models: ModelOption[];
  guest: boolean;
  // The model this chat uses now. A guest whose chat holds another account's
  // model gets V4.1 Flash here, and `refused` names what it held.
  model: ModelOption;
  refused: ModelOption | null;
  // The person's effort, or the one an old choice implies.
  effort: EffortId;
  // True while `effort` comes from an old choice rather than from the person.
  effortHeld: boolean;
  // The line above the text for this model was accepted by sending.
  noteAccepted: boolean;
  deepResearch: boolean;
  messages: ReadonlyArray<{
    role: string;
    status?: string;
    parts: ReadonlyArray<{ type: string; mediaType?: string }>;
    error?: { code?: string };
    id?: string;
    attribution?: { substitution?: unknown; requestedModelId?: string };
  }>;
  selectModel: (id: string) => void | Promise<boolean>;
  selectEffort: (effort: EffortId) => void;
  // One answer from another model; the chat keeps its own.
  regenerateWith: (modelId: string, effort: EffortId) => void;
  // For a guest refused V4 Pro: that question again, on a model they can use.
  answerWith: (messageId: string, modelId: string) => void;
  signIn: () => void;
  openKeys: () => void;
}

export const ModelChoiceContext = createContext<ModelChoice | null>(null);

export function heldChoice(chat: {
  selectedTierId: ModelTierId;
  selectedModelId?: string;
  heldEffort?: EffortId | null;
}): StoredChoice {
  if (!chat.selectedModelId) return choiceForTier(chat.selectedTierId);
  return { modelId: chat.selectedModelId, heldEffort: chat.heldEffort ?? null };
}

// The chosen effort rides on `preferences` in the client, so a failed save rolls
// it back with everything else.
export function withChosenEffort<
  T extends {
    preferences: UserPreferences;
    modelDefaults?: ModelDefaults;
  },
>(bootstrap: T): T {
  return {
    ...bootstrap,
    preferences: {
      ...bootstrap.preferences,
      chosenEffort: bootstrap.modelDefaults?.defaultEffort ?? null,
      defaultModelId: bootstrap.modelDefaults?.defaultModelId,
    },
  };
}

// The composer's own button, so the picker opens where it always does.
export function openModelPicker(): void {
  // The page can hold a trigger that is not on screen.
  [
    ...document.querySelectorAll<HTMLElement>(
      '[data-testid="model-mode-trigger"]',
    ),
  ]
    .find((node) => node.getClientRects().length > 0)
    ?.click();
}
