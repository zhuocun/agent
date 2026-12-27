"use client";

import { Key } from "lucide-react";

import { getUsagePresentation } from "@/components/chat/usage-presentation";
import { useT } from "@/lib/i18n/context";
import type { UsageBudget } from "@/lib/types";

import "@/components/chat/settings-glass.css";

export { getUsagePresentation };

export interface UsageMeterGlassProps {
  usage: UsageBudget;
}

export function UsageMeterGlass({ usage }: UsageMeterGlassProps) {
  const t = useT();
  if (usage.isByok) {
    return (
      <span
        className="g-usage-meter g-usage-byok"
        data-glass-mount="usage-meter-glass"
        title="Your own provider key is active. Platform credits are not used for model token charges."
      >
        <Key aria-hidden="true" size={14} />
        {t("usage.billedToKey")}
      </span>
    );
  }

  const presentation = getUsagePresentation(usage);
  const isWarning = presentation.tone === "warning";
  const isCritical =
    presentation.tone === "critical" || presentation.tone === "exhausted";
  const showBar = presentation.hasSpendCap || presentation.limit > 0;
  const barPct = presentation.hasSpendCap
    ? presentation.spendPct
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
      <span className="g-usage-copy">
        <span className="g-num">{presentation.remainingText}</span>{" "}
        <span>{usage.periodLabel}</span>
      </span>
    </div>
  );
}
