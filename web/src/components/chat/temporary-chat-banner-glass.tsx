"use client";

import type { JSX } from "react";
import { Ghost } from "lucide-react";

import { NoticeGlass } from "@/components/chat/notice-glass";
import { useNoticeWidth } from "@/lib/glass-chrome";
import { cn } from "@/lib/utils";

const TEXT = "Temporary chat — won’t be saved.";

export function TemporaryChatBannerGlass({
  onTurnOff,
  className,
}: {
  onTurnOff: () => void;
  className?: string;
}): JSX.Element {
  const width = useNoticeWidth(TEXT, true);
  return (
    <div className={cn("g-notice-slot", className)}>
      <NoticeGlass width={width}>
        <div
          role="note"
          data-testid="temporary-chat-banner"
          className="g-notice-body"
        >
          <Ghost aria-hidden className="size-5 shrink-0" />
          <span className="g-notice-tx">{TEXT}</span>
          <button type="button" className="g-mini" onClick={onTurnOff}>
            Turn off
          </button>
        </div>
      </NoticeGlass>
    </div>
  );
}
