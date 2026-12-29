// Words the model picker and the composer's line share.

import { switchedSentence } from "@/lib/answer-credit";
import { canRead, canUseModel, type ModelChoice } from "@/lib/model-choice";
import type { ModelOption, PublicAttribution } from "@/lib/types";

const LABEL = { off: "Instant", low: "Low", high: "High", max: "Max" } as const;

// The note on an answer another model wrote: what happened, then what differed.
export function switchedNote(attribution: PublicAttribution): {
  text: string;
  detail: string;
} {
  const { substitution, requestedModelLabel, requestedEffort, effort } =
    attribution;
  const why =
    substitution?.reasonCode === "rate_limited"
      ? "had too many requests"
      : substitution?.reasonCode === "provider_fallback"
        ? "wasn't available"
        : null;
  const sentence = switchedSentence(attribution);
  // Answers asked for by tier, and other reasons, keep the stored reason.
  if (!requestedModelLabel || !why) {
    return { text: `${sentence}.`, detail: substitution?.reasonText ?? "" };
  }
  return {
    text: `${sentence}, which ${why}.`,
    detail:
      !requestedEffort || requestedEffort === effort
        ? ""
        : effort
          ? `It ran at ${LABEL[effort]}, not ${LABEL[requestedEffort]}.`
          : "It has no effort setting.",
  };
}

// The composer's own button, so the picker opens where it always does.
export function openModelPicker(): void {
  [
    ...document.querySelectorAll<HTMLElement>(
      '[data-testid="model-mode-trigger"]',
    ),
  ]
    .find((node) => node.getClientRects().length > 0)
    ?.click();
}

// The newest kind of attachment in the chat that `model` can't read.
export function unreadableInChat(
  model: ModelOption,
  messages: ModelChoice["messages"],
): "image" | "file" | null {
  let found: "image" | "file" | null = null;
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "attachment") continue;
      const type = part.mediaType as "image" | "pdf" | "text";
      if (canRead(model, type)) continue;
      if (type === "image") return "image";
      found = "file";
    }
  }
  return found;
}

// Change Model is offered only when the person can use another one.
export function hasOtherModel(
  choice: ModelChoice,
  suits: (model: ModelOption) => boolean = () => true,
): boolean {
  return choice.models.some(
    (model) =>
      model.id !== choice.model.id &&
      model.available &&
      canUseModel(model, choice.guest) &&
      suits(model),
  );
}
