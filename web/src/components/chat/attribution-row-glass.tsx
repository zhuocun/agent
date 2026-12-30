"use client";

import { useContext, type ComponentProps, type ComponentType } from "react";
import { Route } from "lucide-react";

import type { AttributionRow } from "@/components/chat/attribution-row";
import { EffortTagGlass, EFFORTS } from "@/components/chat/effort-tag-glass";
import { switchedNote } from "@/components/chat/model-copy-glass";
import { ModelChoiceContext } from "@/lib/model-choice";
import { MODEL_TIERS_BY_ID } from "@/lib/model-tiers";
import type { PublicAttribution } from "@/lib/types";

import "./answer-glass.css";

// Under the answer's text and above its sources, when another model wrote it.
export function SwitchNoteGlass({
  attribution,
  shared = false,
  also,
}: {
  attribution: PublicAttribution;
  // Compare's line about its two sides.
  also?: string;
  // A shared page says nothing about whose money paid.
  shared?: boolean;
}) {
  const choice = useContext(ModelChoiceContext);
  const { requestedModelId, isByok, substitution } = attribution;
  if (!substitution) return null;
  const { text, detail } = switchedNote(attribution);
  // The chosen model was on the reader's key and the platform paid.
  const platformPaid =
    !shared &&
    !isByok &&
    requestedModelId &&
    !requestedModelId.startsWith("deepseek")
      ? `It counts toward your monthly limit, not your ${
          choice?.models.find((model) => model.id === requestedModelId)
            ?.providerLabel ?? "own"
        } key.`
      : "";
  const more = [also, detail, platformPaid].filter(Boolean).join(" ");
  return (
    <div className="g-note" data-testid="attribution-substitution">
      <span className="g-note-sec">
        <Route aria-hidden size={20} />
      </span>
      <span>
        {text}
        {more ? <span className="g-note-sec"> {more}</span> : null}
      </span>
    </div>
  );
}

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
    research ?? `served by ${servedModelLabel}`,
    effort && !research ? EFFORTS[effort].spoken : null,
    providerLabel ? `provider ${providerLabel}` : null,
    isByok ? `billed to ${byokLabel.toLowerCase()}` : null,
    outputFormat != null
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
        <div className="g-attr g-foot-model">
          <span>
            <span className="g-attr-model">{research ?? servedModelLabel}</span>
            {effort && !research ? (
              <>
                {" "}
                <EffortTagGlass effort={effort} />
                {effort === "off" ? null : (
                  <span className="g-note-sr"> effort</span>
                )}
              </>
            ) : null}
          </span>
          {isByok ? <span>{byokLabel}</span> : null}
          {outputFormat != null ? (
            <span>{jsonInvalid ? "JSON output (invalid)" : "JSON output"}</span>
          ) : null}
        </div>
      </div>
    </>
  );
}
