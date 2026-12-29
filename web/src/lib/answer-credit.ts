// Who wrote an answer, in the plain words the new UI reads aloud and exports.

import type { EffortId, ModelAttribution, PublicAttribution } from "@/lib/types";

export const SPOKEN_EFFORT: Record<EffortId, string> = {
  off: "Instant",
  low: "Low effort",
  high: "High effort",
  max: "Max effort",
};

// An answer asked for by tier has no recorded model name to quote.
export function switchedSentence(attribution: PublicAttribution): string {
  return `${attribution.servedModelLabel} answered instead of ${attribution.requestedModelLabel ?? "the model you chose"}`;
}

export function answerCredit(
  attribution: ModelAttribution,
  researched: boolean,
  shortName: (modelId: string) => string | undefined,
): string {
  const { modelId, requestedModelId, requestedModelLabel, effort } = attribution;
  const name = attribution.servedModelLabel?.trim() || "Model not recorded";
  const switched = attribution.substitution
    ? `, instead of ${requestedModelLabel ?? "the model you chose"}`
    : "";
  if (researched && modelId) {
    const passedOver =
      !switched && requestedModelId && requestedModelId !== modelId
        ? (shortName(requestedModelId) ?? requestedModelLabel)
        : undefined;
    return `Deep Research on ${name}${passedOver ? `, not ${passedOver}` : ""}${switched}`;
  }
  const key = attribution.isByok
    ? ` · Your ${attribution.providerLabel?.trim() || "API"} key`
    : "";
  return `${name}${effort ? ` · ${SPOKEN_EFFORT[effort]}` : ""}${key}${switched}`;
}
