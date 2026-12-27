"use client";

import type { JSX } from "react";
import { Info, Key } from "lucide-react";

import type { PublicAttributionRowProps } from "@/components/share/public-attribution-row";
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
}: PublicAttributionRowProps): JSX.Element {
  const { isByok, servedModelLabel, substitution } = attribution;
  const servedTierId = assertServedTier(attribution.servedTierId);
  const tierLabel = MODEL_TIERS_BY_ID[servedTierId].label;
  const providerLabel = attribution.providerLabel?.trim() || undefined;
  const byokLabel = providerLabel
    ? `Your ${providerLabel} key`
    : "Your API key";
  const answerLabel = servedModelLabel.trim() || tierLabel;
  const answerLine = `Answered with ${answerLabel}`;
  const ariaLabel = [
    substitution ? `Rerouted: ${substitution.reasonText}` : null,
    answerLine,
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
      {substitution ? (
        <span
          className="fp-chip"
          data-testid="public-attribution-substitution"
        >
          <Info aria-hidden className="fp-icon-xs-lead" />
          <span>{substitution.reasonText}</span>
        </span>
      ) : null}
      <span>{answerLine}</span>
      {isByok ? (
        <span className="fp-chip">
          <Key aria-hidden className="fp-icon-xs" />
          <span>{byokLabel}</span>
        </span>
      ) : null}
    </div>
  );
}
