"use client";

import type { ComponentProps, ComponentType } from "react";
import { Route } from "lucide-react";

import type { AttributionRow } from "@/components/chat/attribution-row";
import { MODEL_TIERS_BY_ID } from "@/lib/model-tiers";
import type { ModelTierId } from "@/lib/types";

import "./answer-glass.css";

type ServedTierId = Exclude<ModelTierId, "auto">;

function servedTierLabelFor(id: ServedTierId): string {
  return MODEL_TIERS_BY_ID[id].label;
}

function requestedTierLabelFor(id: ModelTierId): string {
  return MODEL_TIERS_BY_ID[id].label;
}

function assertServedTier(id: ModelTierId): ServedTierId {
  if (id === "auto") {
    throw new Error(
      "attribution.servedTierId must be a concrete tier; 'auto' must be resolved upstream",
    );
  }
  return id;
}

export function AttributionRowGlass({
  current: _Current,
  attribution,
}: ComponentProps<typeof AttributionRow> & {
  current: ComponentType<ComponentProps<typeof AttributionRow>>;
}) {
  void _Current;
  const { substitution, isByok, servedModelLabel, outputFormat } = attribution;
  const jsonInvalid = attribution.outputValid === false;
  const servedTierId = assertServedTier(attribution.servedTierId);
  const providerLabel = attribution.providerLabel?.trim() || undefined;
  const tierLabel = servedTierLabelFor(servedTierId);
  const byokLabel = providerLabel
    ? `Your ${providerLabel} key`
    : "Your API key";

  const triggerLabel = [
    substitution
      ? `Rerouted from ${requestedTierLabelFor(attribution.requestedTierId)} tier`
      : null,
    `served by ${servedModelLabel}`,
    providerLabel ? `provider ${providerLabel}` : null,
    `${tierLabel} tier`,
    isByok ? `billed to ${byokLabel.toLowerCase()}` : null,
    outputFormat !== undefined
      ? jsonInvalid
        ? "structured JSON output (invalid)"
        : "structured JSON output"
      : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <span hidden data-glass-mount="attribution-row-glass" />
      <div data-testid="message-attribution" aria-label={triggerLabel}>
        {substitution ? (
          <div className="g-note" data-testid="attribution-substitution">
            <span className="g-note-warn">
              <Route aria-hidden size={20} />
            </span>
            <span>
              You chose {requestedTierLabelFor(attribution.requestedTierId)}.{" "}
              {servedModelLabel} answered instead.{" "}
              <span className="g-note-sec">{substitution.reasonText}</span>
            </span>
          </div>
        ) : null}
        <div className="g-attr g-foot-model">
          {substitution ? null : <span>{servedModelLabel}</span>}
          {isByok ? <span>{byokLabel}</span> : null}
          {outputFormat !== undefined ? (
            <span>{jsonInvalid ? "JSON output (invalid)" : "JSON output"}</span>
          ) : null}
        </div>
      </div>
    </>
  );
}
