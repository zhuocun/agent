"use client";

import { useEffect, useState, type JSX } from "react";
import { Check, Database, Minus, ShieldCheck, ShieldOff } from "lucide-react";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { fetchModelDirectory } from "@/lib/apiClient";
import type {
  ModelDirectoryEntry,
  ModelDirectoryTier,
  ProviderDataPolicy,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export interface ModelDirectoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface ModelDirectoryBodyProps {
  // Drives the load lifecycle. When hosted in the Settings hub this is the "is
  // the Models tab active" flag; standalone it mirrors dialog open.
  active: boolean;
}

const STATUS_COPY: Record<
  ModelDirectoryEntry["status"],
  { label: string; variant: "secondary" | "outline" | "ghost" }
> = {
  available: { label: "Available", variant: "secondary" },
  pending: { label: "Coming soon", variant: "outline" },
  unavailable: { label: "Unavailable", variant: "ghost" },
};

function retentionPhrase(policy: ProviderDataPolicy): string {
  if (policy.retentionDays === null || policy.retentionDays === undefined) {
    return "Retention not disclosed";
  }
  if (policy.retentionDays === 0) return "No retention";
  return `Retained up to ${policy.retentionDays} days`;
}

function SectionHeading({ children }: { children: string }): JSX.Element {
  return (
    <h3 className="ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h3>
  );
}

// A single capability pill — a check or a dash so the row reads as a quick
// yes/no comparison rather than a wall of text.
function Capability({
  on,
  label,
}: {
  on: boolean;
  label: string;
}): JSX.Element {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 ui-caption",
        on ? "text-foreground" : "text-muted-foreground",
      )}
    >
      {on ? (
        <Check aria-hidden className="size-3" />
      ) : (
        <Minus aria-hidden className="size-3" />
      )}
      {label}
    </span>
  );
}

function PolicyBlock({
  policy,
}: {
  policy: ProviderDataPolicy | null;
}): JSX.Element {
  if (policy === null) {
    // A route with no published policy renders honestly as "unavailable" — we
    // never fabricate a guess.
    return (
      <p
        className="ui-caption text-muted-foreground"
        data-testid="policy-unavailable"
      >
        Data policy unavailable for this route.
      </p>
    );
  }
  return (
    <div className="space-y-1.5" data-testid="data-policy">
      <p className="flex items-center gap-1.5 ui-caption font-medium">
        {policy.trainsOnData ? (
          <ShieldOff aria-hidden className="size-3.5 text-warning-text" />
        ) : (
          <ShieldCheck aria-hidden className="size-3.5 text-muted-foreground" />
        )}
        {policy.policyLabel}
      </p>
      <ul className="grid grid-cols-1 gap-1 ui-caption text-muted-foreground sm:grid-cols-2">
        <li className="flex items-center gap-1.5">
          <Database aria-hidden className="size-3 shrink-0" />
          Data residency: {policy.dataResidency}
        </li>
        <li>
          Training:{" "}
          {policy.trainsOnData
            ? `may train (default ${policy.trainingDefault.replace("_", " ")})`
            : "never trains on your data"}
        </li>
        <li>{retentionPhrase(policy)}</li>
        <li>
          {policy.zeroDataRetentionAvailable
            ? "Zero-data-retention available"
            : "No zero-data-retention option"}
        </li>
      </ul>
    </div>
  );
}

function TierRow({
  tier,
  providerId,
}: {
  tier: ModelDirectoryTier;
  providerId: string;
}): JSX.Element {
  return (
    <li
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-1 py-1.5"
      data-testid="directory-tier"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="ui-list-row font-medium capitalize">{tier.tierId}</span>
        {tier.modelLabel ? (
          <span className="truncate ui-caption text-muted-foreground">
            {tier.modelLabel}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Capability on={tier.supportsWebSearch} label="Web" />
        <Capability on={tier.supportsAttachments} label="Files" />
        <Capability on={tier.supportsVision} label="Vision" />
      </div>
      {tier.listPriceInPerM > 0 ? (
        <p className="w-full ui-caption text-muted-foreground" data-testid="directory-tier-price">
          {providerId === "deepseek"
            ? `Off-peak $${tier.listPriceInPerM.toFixed(3)} in / $${tier.listPriceOutPerM.toFixed(2)} out · Peak $${(tier.listPriceInPerM * 2).toFixed(3)} / $${(tier.listPriceOutPerM * 2).toFixed(2)} per 1M`
            : `$${tier.listPriceInPerM} in / $${tier.listPriceOutPerM} out per 1M`}
        </p>
      ) : null}
    </li>
  );
}

function ProviderCard({
  entry,
}: {
  entry: ModelDirectoryEntry;
}): JSX.Element {
  const status = STATUS_COPY[entry.status];
  return (
    <section
      data-testid="directory-provider"
      data-provider={entry.providerId}
    >
      <Card variant="glass" density="spacious">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="ui-list-row font-semibold">{entry.label}</h3>
          <Badge variant={status.variant}>{status.label}</Badge>
          {entry.defaultRouteEligible ? (
            <Badge variant="outline">Default-eligible</Badge>
          ) : null}
        </div>

        <PolicyBlock policy={entry.dataPolicy} />

        {entry.tiers.length > 0 ? (
          <ul className="space-y-0.5 border-t border-border/50 pt-2">
            {entry.tiers.map((tier) => (
              <TierRow key={tier.tierId} tier={tier} providerId={entry.providerId} />
            ))}
          </ul>
        ) : (
          <p className="border-t border-border/50 pt-2 ui-caption text-muted-foreground">
            No tiers available on this route yet.
          </p>
        )}
      </Card>
    </section>
  );
}

// Model & data-policy directory. A read-only,
// registry-derived catalog of every provider route with its data policy and
// per-tier capabilities + list prices, so a user can compare routes before
// choosing one. Anonymous-allowed; the catalog is identical for every caller.
export function ModelDirectoryBody({
  active,
}: ModelDirectoryBodyProps): JSX.Element {
  const open = active;
  const [entries, setEntries] = useState<ModelDirectoryEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  const loading = open && !loaded && error === null;

  return (
    <div data-testid="model-directory-dialog" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1.5 text-center sm:text-left">
        <h2 className="text-lg leading-none font-semibold">
          Models &amp; data policies
        </h2>
        <p className="ui-body text-muted-foreground">
          Compare each provider route&apos;s data handling and capabilities.
          Facts come straight from the live model registry.
        </p>
      </div>

      {/* The listing is read-only text with no focusable control, so the
          scroller itself takes focus or a keyboard user could not scroll it
          (WCAG 2.1.1; axe scrollable-region-focusable). The ring is inset
          because the dialog clips anything drawn outside the scroller. */}
      <div
        role="region"
        aria-label="Models and data policies"
        tabIndex={0}
        className="-mr-2 mt-4 min-h-0 max-h-[60dvh] flex-1 space-y-3 overflow-y-auto overscroll-contain rounded-md pr-2 pb-8 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--color-ring)] sm:max-h-none"
      >
        {loading ? (
          <p className="ui-body text-muted-foreground">Loading…</p>
        ) : error ? (
          <Alert variant="inline">
            {error}
          </Alert>
        ) : (
          <SectionListing entries={entries} />
        )}
      </div>
    </div>
  );
}

// Standalone dialog wrapper — preserved for any standalone caller. The body is
// the same one the Settings hub hosts as a tab.
export function ModelDirectoryDialog({
  open,
  onOpenChange,
}: ModelDirectoryDialogProps): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex [--dialog-max-h:80dvh] max-h-[80dvh] min-h-0 flex-col overflow-hidden sm:max-h-[85dvh]">
        {open ? <ModelDirectoryBody active={open} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function SectionListing({
  entries,
}: {
  entries: ModelDirectoryEntry[];
}): JSX.Element {
  if (entries.length === 0) {
    return (
      <p className="ui-body text-muted-foreground">
        No provider routes are configured.
      </p>
    );
  }
  return (
    <div className="space-y-3" data-testid="directory-list">
      <SectionHeading>Provider routes</SectionHeading>
      {entries.map((entry) => (
        <ProviderCard key={entry.providerId} entry={entry} />
      ))}
    </div>
  );
}
