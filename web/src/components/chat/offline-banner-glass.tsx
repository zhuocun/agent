"use client";

import type { JSX } from "react";
import { CloudOff } from "lucide-react";

import { NoticeGlass } from "@/components/chat/notice-glass";
import { useNoticeWidth } from "@/lib/glass-chrome";
import { cn } from "@/lib/utils";

const TEXT = "Offline. Drafts stay on this device.";

export function OfflineBannerGlass({
  className,
}: {
  className?: string;
}): JSX.Element {
  const width = useNoticeWidth(TEXT, false);
  return (
    <div className={cn("g-notice-slot", className)}>
      <NoticeGlass width={width}>
        <div role="status" data-testid="offline-banner" className="g-notice-body">
          <CloudOff aria-hidden className="size-5 shrink-0" />
          <span className="g-notice-tx">{TEXT}</span>
          <span style={{ width: 8 }} />
        </div>
      </NoticeGlass>
    </div>
  );
}
