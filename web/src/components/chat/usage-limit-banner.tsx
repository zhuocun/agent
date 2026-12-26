"use client";

import type { JSX } from "react";
import { Gauge } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { UsageLimitNotice } from "@/components/chat/usage-presentation";
import { GlassSeam } from "@/lib/glass-seam";
import { cn } from "@/lib/utils";

export interface UsageLimitBannerProps {
  notice: UsageLimitNotice;
  cheaperTierLabel?: string | null;
  onViewUsage: () => void;
  onUseCheaperTier?: () => void;
  onAddKey: () => void;
  className?: string;
}

// Working-surface limit notice. Same pill geometry as the offline, degraded
// and temporary banners so a stack keeps one height and never covers the
// thread (UI-STATE-4, UI-CRAFT-10, UI-CRAFT-11).
function loadUsageLimitBannerGlass() {
  return import("@/components/chat/usage-limit-banner-glass").then(
    (mod) => mod.UsageLimitBannerGlass,
  );
}

export function UsageLimitBanner(props: UsageLimitBannerProps): JSX.Element {
  return (
    <GlassSeam
      load={loadUsageLimitBannerGlass}
      Current={UsageLimitBannerCurrent}
      props={props}
    />
  );
}

function UsageLimitBannerCurrent({
  notice,
  cheaperTierLabel,
  onViewUsage,
  onUseCheaperTier,
  onAddKey,
  className,
}: UsageLimitBannerProps): JSX.Element {
  return (
    <div className={cn("flex justify-center px-3 pt-1", className)}>
      <div
        role="status"
        data-testid="usage-limit-banner"
        className="inline-flex h-11 max-w-full items-center gap-1.5 rounded-full bg-warning pl-3 pr-1 ui-caption text-warning-foreground ring-1 ring-warning-foreground/20"
      >
        <Gauge aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">
          <span className="font-medium">{notice.title}</span>
          <span className="hidden sm:inline"> — {notice.body}</span>
        </span>
        {notice.showContinue && cheaperTierLabel && onUseCheaperTier ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onUseCheaperTier}
            className="ml-0.5 h-11 px-3 ui-caption underline-offset-4 hover:underline"
          >
            Use {cheaperTierLabel}
          </Button>
        ) : null}
        {notice.showContinue ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onAddKey}
            className="ml-0.5 h-11 px-3 ui-caption underline-offset-4 hover:underline"
          >
            Add your key
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onViewUsage}
            className="ml-0.5 h-11 px-3 ui-caption underline-offset-4 hover:underline"
          >
            View usage
          </Button>
        )}
      </div>
    </div>
  );
}
