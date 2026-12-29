"use client";

import { useContext, type ComponentProps, type ComponentType } from "react";
import { Route } from "lucide-react";

import type { AttributionRow } from "@/components/chat/attribution-row";
import { EffortTagGlass, EFFORTS } from "@/components/chat/effort-tag-glass";
import { ModelChoiceContext } from "@/lib/model-choice";
import { MODEL_TIERS_BY_ID } from "@/lib/model-tiers";

import "./answer-glass.css";

export function AttributionRowGlass({
  current: _Current,
  attribution,
  researched = false,
}: ComponentProps<typeof AttributionRow> & {
  current: ComponentType<ComponentProps<typeof AttributionRow>>;
  // The answer ran as Deep Research.
  researched?: boolean;
}) {
  void _Current;
  const { substitution, isByok, servedModelLabel, outputFormat, effort } =
    attribution;
  const jsonInvalid = attribution.outputValid === false;
  const providerLabel = attribution.providerLabel?.trim() || undefined;
  const byokLabel = providerLabel
    ? `Your ${providerLabel} key`
    : "Your API key";
  // An answer asked for by tier has no recorded model name to quote.
  const asked =
    attribution.requestedModelLabel ??
    MODEL_TIERS_BY_ID[attribution.requestedTierId].label;
  // Deep Research runs on V4.1 Flash. It names the model the chat uses only
  // when that is another one. Answers from before model requests keep their
  // recorded name alone.
  const choice = useContext(ModelChoiceContext);
  const passedOver =
    attribution.requestedModelId &&
    attribution.requestedModelId !== attribution.modelId &&
    !substitution
      ? (choice?.models.find(
          (model) => model.id === attribution.requestedModelId,
        )?.shortName ?? asked)
      : null;
  const research =
    researched && attribution.modelId
      ? `Deep Research on ${servedModelLabel}${passedOver ? `, not ${passedOver}` : ""}`
      : null;

  const triggerLabel = [
    substitution ? `Rerouted from ${asked}` : null,
    research ?? `served by ${servedModelLabel}`,
    effort && !research ? EFFORTS[effort].spoken : null,
    providerLabel ? `provider ${providerLabel}` : null,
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
              You chose {asked}. {servedModelLabel} answered instead.{" "}
              <span className="g-note-sec">{substitution.reasonText}</span>
            </span>
          </div>
        ) : null}
        <div className="g-attr g-foot-model">
          {substitution && !effort ? null : (
            <span>
              <span className="g-attr-model">
                {research ?? servedModelLabel}
              </span>
              {effort && !research ? (
                <>
                  {" "}
                  <EffortTagGlass effort={effort} />
                </>
              ) : null}
            </span>
          )}
          {isByok ? <span>{byokLabel}</span> : null}
          {outputFormat !== undefined ? (
            <span>{jsonInvalid ? "JSON output (invalid)" : "JSON output"}</span>
          ) : null}
        </div>
      </div>
    </>
  );
}
