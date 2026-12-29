"use client";

import type { JSX } from "react";
import { CloudOff } from "lucide-react";

import { GlassSeam } from "@/lib/glass-seam";
import { cn } from "@/lib/utils";

// Calm connectivity pill for the top status slot. Shares the degraded and
// temporary banners' shape so stacked pills keep one height. Temporary mode
// keeps its own banner beside this one, so this pill does not restate it.
export function OfflineBanner(props: { className?: string }): JSX.Element {
  return (
    <GlassSeam
      surface="offline"
      Current={OfflineBannerCurrent}
      props={props}
    />
  );
}

function OfflineBannerCurrent({
  className,
}: {
  className?: string;
}): JSX.Element {
  return (
    // The glass shell keeps content clear of this one too, since the glass
    // notice's script cannot load once the network is gone.
    <div
      data-notice-slot=""
      className={cn("flex justify-center px-3 pt-1", className)}
    >
      <div
        role="status"
        data-testid="offline-banner"
        className="inline-flex h-11 max-w-full items-center gap-1.5 rounded-full bg-muted px-3.5 ui-caption text-muted-foreground ring-1 ring-border"
      >
        <CloudOff aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0">
          <span className="font-medium text-foreground">Offline</span>
          <span> — drafts stay on this device.</span>
        </span>
      </div>
    </div>
  );
}
