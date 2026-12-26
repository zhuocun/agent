"use client";

import type { JSX } from "react";
import { Gauge } from "lucide-react";

import { NoticeGlass } from "@/components/chat/notice-glass";
import type { UsageLimitNotice } from "@/components/chat/usage-presentation";
import { measureGlassText, useNoticeWidth } from "@/lib/glass-chrome";
import { useLayout } from "@/lib/use-layout";
import { cn } from "@/lib/utils";

export interface UsageLimitBannerGlassProps {
  notice: UsageLimitNotice;
  cheaperTierLabel?: string | null;
  onViewUsage: () => void;
  onUseCheaperTier?: () => void;
  onAddKey: () => void;
  className?: string;
}

export function UsageLimitBannerGlass({
  notice,
  cheaperTierLabel,
  onViewUsage,
  onUseCheaperTier,
  onAddKey,
  className,
}: UsageLimitBannerGlassProps): JSX.Element {
  const layout = useLayout();
  const text = `${notice.title}${notice.body ? ` — ${notice.body}` : ""}`;
  const cheaper =
    notice.showContinue && cheaperTierLabel && onUseCheaperTier
      ? `Use ${cheaperTierLabel}`
      : null;
  const second = notice.showContinue ? "Add your key" : "View usage";
  const actionWidth =
    (cheaper ? measureGlassText(cheaper, "600 15px") + 20 : 0) +
    measureGlassText(second, "600 15px") +
    20;
  const width = useNoticeWidth(text, true, actionWidth);
  const pane = typeof window === "undefined" ? 390 : window.innerWidth;
  const stacked =
    layout.mode === "phone" || (width != null && width >= pane - 32);

  return (
    <div className={cn("g-notice-slot", className)}>
      <NoticeGlass width={stacked ? Math.min(pane - 32, width ?? pane - 32) : width}>
        <div
          role="status"
          data-testid="usage-limit-banner"
          className={cn("g-notice-body", stacked && "g-notice-stack")}
        >
          <Gauge aria-hidden className="size-5 shrink-0" />
          <span className="g-notice-tx">{text}</span>
          <span className="g-notice-actions">
            {cheaper ? (
              <button
                type="button"
                className="g-mini"
                onClick={onUseCheaperTier}
              >
                {cheaper}
              </button>
            ) : null}
            {notice.showContinue ? (
              <button type="button" className="g-mini" onClick={onAddKey}>
                Add your key
              </button>
            ) : (
              <button type="button" className="g-mini" onClick={onViewUsage}>
                View usage
              </button>
            )}
          </span>
        </div>
      </NoticeGlass>
    </div>
  );
}
