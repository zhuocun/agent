"use client";

import { useEffect, useState, type ComponentProps, type JSX } from "react";

import type { ModelDirectoryBody } from "@/components/chat/model-directory-dialog";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { fetchModelDirectory } from "@/lib/apiClient";
import type {
  ModelDirectoryEntry,
  ModelDirectoryTier,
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

function pricePhrase(tier: ModelDirectoryTier, providerId: string): string {
  if (tier.listPriceInPerM <= 0) return "";
  if (providerId === "deepseek") {
    return `Off-peak $${tier.listPriceInPerM.toFixed(3)} in / $${tier.listPriceOutPerM.toFixed(2)} out · Peak $${(tier.listPriceInPerM * 2).toFixed(3)} / $${(tier.listPriceOutPerM * 2).toFixed(2)} per 1M`;
  }
  return `$${tier.listPriceInPerM} in / $${tier.listPriceOutPerM} out per 1M`;
}

function capabilityPhrase(tier: ModelDirectoryTier): string {
  return [
    tier.supportsWebSearch ? "Web" : null,
    tier.supportsAttachments ? "Files" : null,
    tier.supportsVision ? "Images" : null,
  ]
    .filter((item): item is string => item !== null)
    .join(", ");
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
}: ComponentProps<typeof ModelDirectoryBody>): JSX.Element {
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
      <h2 className="e2-title">Models and Data</h2>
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
                    {entry.tiers.length > 0 ? (
                      entry.tiers.map((tier) => (
                        <div
                          key={tier.tierId}
                          className="g-row"
                          data-testid="directory-tier"
                        >
                          <span className="e2-row-main">
                            <span className="capitalize">{tier.tierId}</span>
                            {tier.modelLabel ? (
                              <span className="e2-sub">{tier.modelLabel}</span>
                            ) : null}
                            {pricePhrase(tier, entry.providerId) ? (
                              <span
                                className="e2-sub"
                                data-testid="directory-tier-price"
                              >
                                {pricePhrase(tier, entry.providerId)}
                              </span>
                            ) : null}
                          </span>
                          <span className="e2-row-value">
                            {capabilityPhrase(tier)}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="g-row">
                        <span className="e2-row-main">
                          No tiers available on this route yet.
                        </span>
                      </div>
                    )}
                  </div>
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
