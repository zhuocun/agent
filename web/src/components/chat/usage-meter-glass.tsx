"use client";

import { Key } from "lucide-react";

import { getUsagePresentation } from "@/components/chat/usage-presentation";
import { useT } from "@/lib/i18n/context";
import { formatUsdCurrency } from "@/lib/money";
import type { UsageBudget } from "@/lib/types";

import "@/components/chat/settings-glass.css";

export { getUsagePresentation };

export interface UsageMeterGlassProps {
  usage: UsageBudget;
}

function capLabel(cap: number): string {
  return Number.isInteger(cap) ? `$${cap}` : formatUsdCurrency(cap);
}

// The "Used This Month" row: what was used, over a bar as wide as the row.
export function UsageMeterGlass({ usage }: UsageMeterGlassProps) {
  const t = useT();
  if (usage.isByok) {
    return (
      <div
        className="g-usage-meter"
        data-glass-mount="usage-meter-glass"
        title="Your own provider key is active. Platform credits are not used for model token charges."
      >
        <span className="g-usage-line">
          <span className="g-m">Used This Month</span>
          <span className="g-usage-byok">
            <Key aria-hidden="true" size={14} />
            {t("usage.billedToKey")}
          </span>
        </span>
      </div>
    );
  }

  const presentation = getUsagePresentation(usage);
  const isWarning = presentation.tone === "warning";
  const isCritical =
    presentation.tone === "critical" || presentation.tone === "exhausted";
  const cap = usage.effectiveQuotaUsd ?? 0;
  const spend = Math.max(0, usage.monthlySpendUsd ?? 0);
  const value = presentation.hasSpendCap
    ? `${formatUsdCurrency(spend)} of ${capLabel(cap)}`
    : presentation.limit > 0
      ? `${presentation.used.toLocaleString("en-US")} of ${presentation.limit.toLocaleString("en-US")}`
      : formatUsdCurrency(spend);
  const showBar = presentation.hasSpendCap || presentation.limit > 0;
  const barPct = presentation.hasSpendCap
    ? Math.min(100, Math.round((spend / cap) * 100))
    : presentation.pct;
  const toneClass = isCritical
    ? "g-usage-critical"
    : isWarning
      ? "g-usage-warning"
      : "";

  return (
    <div
      className={`g-usage-meter ${toneClass}`.trim()}
      data-glass-mount="usage-meter-glass"
      title={presentation.accessibleLabel}
    >
      <span className="g-usage-line">
        <span className="g-m">Used This Month</span>
        <span className="g-usage-value g-num">{value}</span>
      </span>
      {showBar ? (
        <span
          className="g-meter"
          role="progressbar"
          aria-label={presentation.accessibleLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPct}
          aria-valuetext={presentation.detailText}
        >
          <i style={{ width: `${barPct}%` }} />
        </span>
      ) : null}
    </div>
  );
}
