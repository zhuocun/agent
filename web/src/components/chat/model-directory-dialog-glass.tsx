"use client";

import { useEffect, useState, type ComponentProps, type JSX } from "react";

import { EFFORTS } from "@/components/chat/effort-tag-glass";
import type { ModelDirectoryBody } from "@/components/chat/model-directory-dialog";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { fetchModelDirectory } from "@/lib/apiClient";
import { V4_PRO_MODEL_ID } from "@/lib/model-choice";
import type {
  ModelDirectoryEntry,
  ModelOption,
  ModelTier,
  ProviderDataPolicy,
} from "@/lib/types";

import "./dialogs-e2-glass.css";

function retentionPhrase(policy: ProviderDataPolicy): string {
  if (policy.retentionDays === null || policy.retentionDays === undefined) {
    return "Retention not disclosed";
  }
  if (policy.retentionDays === 0) return "No retention";
  return `Retained up to ${policy.retentionDays} days`;
}

function trainingPhrase(policy: ProviderDataPolicy): string {
  if (!policy.trainsOnData) return "Never";
  return `May train (default ${policy.trainingDefault.replace("_", " ")})`;
}

function rate(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

// Off-peak prices: the card's footnote says when they double.
function pricePhrase(model: ModelOption): string {
  const price = (value: number) => rate(model.isPeakPrice ? value / 2 : value);
  const cached =
    model.cacheReadPerM == null ? "" : `, ${price(model.cacheReadPerM)} cached`;
  return `${price(model.priceInPerM)} in, ${price(model.priceOutPerM)} out${cached}`;
}

function capabilityPhrase(model: ModelOption): string {
  return [
    model.supportsWebSearch ? "Web" : null,
    model.supportsAttachments ? "Files" : null,
    model.supportsVision ? "Images" : null,
  ]
    .filter((item): item is string => item !== null)
    .join(", ");
}

const FOOTNOTES: Record<string, string> = {
  deepseek:
    "Prices shown are off-peak, per million tokens. They double at peak hours: Monday to Friday, 01:00 to 04:00 and 06:00 to 10:00 UTC, except Chinese public holidays. Effort can be Instant, Low, High or Max.",
  anthropic: "With your own key. These models have no effort setting.",
  openai: "With your own key.",
};

// OpenAI models differ in the efforts they take, so each row lists its own.
function effortPhrase(model: ModelOption): string {
  if (model.efforts.length === 0) return "No effort setting";
  // en-GB leaves out the comma before "or".
  const list = new Intl.ListFormat("en-GB", { type: "disjunction" });
  return `Effort can be ${list.format(model.efforts.map((id) => EFFORTS[id].label))}`;
}

function statusPhrase(entry: ModelDirectoryEntry): string | null {
  switch (entry.status) {
    case "available":
      return entry.defaultRouteEligible ? "Default" : null;
    case "pending":
      return "Coming soon";
    case "unavailable":
      return "Unavailable";
    default: {
      const exhaustive: never = entry.status;
      return exhaustive;
    }
  }
}

export function ModelDirectoryBodyGlass({
  active,
  models = [],
  tiers,
}: ComponentProps<typeof ModelDirectoryBody> & {
  models?: ModelOption[];
  tiers: ModelTier[];
}): JSX.Element {
  const [entries, setEntries] = useState<ModelDirectoryEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let cancelled = false;
    void (async () => {
      try {
        const directory = await fetchModelDirectory(controller.signal);
        if (cancelled) return;
        setEntries(directory);
        setLoaded(true);
      } catch {
        if (cancelled) return;
        setError("Couldn't load the model directory. Please try again.");
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [active]);

  const loading = active && !loaded && error === null;

  return (
    <div data-testid="model-directory-dialog" className="e2-body">
      <span hidden data-glass-mount="model-directory-dialog-glass" />
      <div
        role="region"
        aria-label="Models and data policies"
        tabIndex={0}
      >
        {loading ? (
          <section className="g-card e2-group" aria-busy="true">
            <div className="g-row">
              <SkeletonGlass width="60%" label="Loading models" />
            </div>
          </section>
        ) : null}
        {error ? (
          <p role="alert" className="e2-error">
            {error}
          </p>
        ) : null}
        {!loading && !error
          ? entries.map((entry) => {
              const status = statusPhrase(entry);
              const ownModels = models.filter(
                (model) => model.providerId === entry.providerId,
              );
              return (
                <section
                  key={entry.providerId}
                  className="e2-group"
                  data-testid="directory-provider"
                  data-provider={entry.providerId}
                >
                  <h3>
                    {entry.label}
                    {status ? ` · ${status}` : ""}
                  </h3>
                  <div className="g-card">
                    {entry.dataPolicy ? (
                      <>
                        <div className="g-row" data-testid="data-policy">
                          <span className="e2-row-main">Used for training</span>
                          <span className="e2-row-value">
                            {trainingPhrase(entry.dataPolicy)}
                          </span>
                        </div>
                        <div className="g-row">
                          <span className="e2-row-main">
                            Where data is processed
                          </span>
                          <span className="e2-row-value">
                            {entry.dataPolicy.dataResidency}
                          </span>
                        </div>
                        <div className="g-row">
                          <span className="e2-row-main">How long it&apos;s kept</span>
                          <span className="e2-row-value">
                            {retentionPhrase(entry.dataPolicy)}
                          </span>
                        </div>
                        <div className="g-row">
                          <span className="e2-row-main">Zero data retention</span>
                          <span className="e2-row-value">
                            {entry.dataPolicy.zeroDataRetentionAvailable
                              ? "Available"
                              : "Not available"}
                          </span>
                        </div>
                        <div className="g-row">
                          <span className="e2-row-main">
                            {entry.dataPolicy.policyLabel}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="g-row" data-testid="policy-unavailable">
                        <span className="e2-row-main">
                          Data policy unavailable for this route.
                        </span>
                      </div>
                    )}
                    {ownModels.map((model) => {
                      // Only DeepSeek's models say who can use them.
                      const platform = entry.providerId === "deepseek";
                      const context = tiers.find(
                        (tier) =>
                          tier.id ===
                          (model.id === V4_PRO_MODEL_ID ? "smart" : "fast"),
                      )?.contextHint;
                      // Beside the name these would wrap the prices on a phone.
                      const reads = [
                        platform && context ? `${context} context` : null,
                        capabilityPhrase(model) || null,
                      ]
                        .filter((item): item is string => item !== null)
                        .join(". ");
                      return (
                        <div
                          key={model.id}
                          className="g-row"
                          data-testid="directory-model"
                        >
                          <span className="e2-row-main">
                            {model.name}
                            <span className="e2-sub">{pricePhrase(model)}</span>
                            {reads ? (
                              <span className="e2-sub">{reads}</span>
                            ) : null}
                            {platform ? (
                              <span className="e2-sub">
                                {model.requiresAccount
                                  ? "Any account. It doesn't need the Pro plan"
                                  : "Guests and every account"}
                              </span>
                            ) : null}
                            {entry.providerId === "openai" ? (
                              <span className="e2-sub">{effortPhrase(model)}</span>
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                    {ownModels.length === 0 ? (
                      <div className="g-row">
                        <span className="e2-row-main">
                          No models on this provider yet.
                        </span>
                      </div>
                    ) : null}
                  </div>
                  {ownModels.length > 0 && FOOTNOTES[entry.providerId] ? (
                    <p className="e2-foot">{FOOTNOTES[entry.providerId]}</p>
                  ) : null}
                </section>
              );
            })
          : null}
        {!loading && !error ? (
          <p className="e2-foot">Prices are per million tokens.</p>
        ) : null}
      </div>
    </div>
  );
}
