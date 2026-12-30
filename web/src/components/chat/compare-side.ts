// A Compare side in the new UI, in the tier's shape the columns already read.

import { EFFORTS } from "@/components/chat/effort-tag-glass";
import {
  appliedEffort,
  modelAsTier,
  type CompareSide,
} from "@/lib/model-choice";
import type { EffortId, ModelOption, ModelTier } from "@/lib/types";

export type SideTier = ModelTier & {
  side?: {
    modelId: string;
    shortName: string;
    // Null when the model has no effort setting.
    effort: EffortId | null;
    // What the request carries: the server applies it to the model.
    asked?: EffortId;
  };
};

// "V4 Pro · Max", or the name alone for a model with no effort setting.
export function sideName(model: ModelOption, effort: EffortId): string {
  const applied = appliedEffort(model, effort);
  return applied ? `${model.shortName} · ${EFFORTS[applied].label}` : model.shortName;
}

export function sideTier(model: ModelOption, side: CompareSide): SideTier {
  return {
    ...modelAsTier(model),
    label: sideName(model, side.effort),
    side: {
      modelId: model.id,
      shortName: model.shortName,
      effort: appliedEffort(model, side.effort),
      asked: model.efforts.length ? side.effort : undefined,
    },
  };
}

// Two sides with one key run the same model the same way.
export function sideKey(tier: SideTier): string {
  return tier.side ? `${tier.side.modelId}:${tier.side.effort}` : tier.id;
}
