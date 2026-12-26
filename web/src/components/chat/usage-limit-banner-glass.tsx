"use client";

import type { JSX } from "react";
import { Gauge } from "lucide-react";

import { NoticeGlass } from "@/components/chat/notice-glass";
import type { UsageLimitNotice } from "@/components/chat/usage-presentation";
import { useNoticeWidth } from "@/lib/glass-chrome";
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
  const text = `${notice.title}${notice.body ? ` — ${notice.body}` : ""}`;
  const width = useNoticeWidth(text, true);
  return (
    <div className={cn("g-notice-slot", className)}>
      <NoticeGlass width={width}>
        <div
          role="status"
          data-testid="usage-limit-banner"
          className="g-notice-body"
        >
          <Gauge aria-hidden className="size-5 shrink-0" />
          <span className="g-notice-tx">{text}</span>
          {notice.showContinue && cheaperTierLabel && onUseCheaperTier ? (
            <button
              type="button"
              className="g-mini"
              onClick={onUseCheaperTier}
            >
              Use {cheaperTierLabel}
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
        </div>
      </NoticeGlass>
    </div>
  );
}
