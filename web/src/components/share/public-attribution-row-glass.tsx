"use client";

import type { JSX } from "react";
import { Key } from "lucide-react";

import { EffortTagGlass } from "@/components/chat/effort-tag-glass";
import type { PublicAttributionRowProps } from "@/components/share/public-attribution-row";
import { SPOKEN_EFFORT } from "@/lib/answer-credit";
import { MODEL_TIERS_BY_ID } from "@/lib/model-tiers";
import type { ModelTierId } from "@/lib/types";

type ServedTierId = Exclude<ModelTierId, "auto">;

function assertServedTier(id: ModelTierId): ServedTierId {
  if (id === "auto") {
    throw new Error(
      "attribution.servedTierId must be a concrete tier; 'auto' must be resolved upstream",
    );
  }
  return id;
}

export function PublicAttributionRowGlass({
  attribution,
  researched = false,
}: PublicAttributionRowProps & {
  // The answer ran as Deep Research.
  researched?: boolean;
}): JSX.Element {
  const { isByok, servedModelLabel, effort } = attribution;
  const servedTierId = assertServedTier(attribution.servedTierId);
  const tierLabel = MODEL_TIERS_BY_ID[servedTierId].label;
  const providerLabel = attribution.providerLabel?.trim() || undefined;
  const byokLabel = providerLabel
    ? `Your ${providerLabel} key`
    : "Your API key";
  const answerLabel = servedModelLabel.trim() || tierLabel;
  const research = researched && !!attribution.modelId;
  const answerLine = research
    ? `Answered by Deep Research on ${answerLabel}`
    : `Answered with ${answerLabel}`;
  const ariaLabel = [
    answerLine,
    effort && !research ? SPOKEN_EFFORT[effort] : null,
    providerLabel ? `provider ${providerLabel}` : null,
    isByok ? byokLabel : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div
      className="fp-attr"
      data-testid="public-attribution"
      data-glass-mount="public-attribution-row-glass"
      aria-label={ariaLabel}
    >
      <span>
        {answerLine}
        {effort && !research ? (
          <>
            {" "}
            <EffortTagGlass effort={effort} />
          </>
        ) : null}
      </span>
      {isByok ? (
        <span className="fp-chip">
          <Key aria-hidden className="fp-icon-xs" />
          <span>{byokLabel}</span>
        </span>
      ) : null}
    </div>
  );
}
