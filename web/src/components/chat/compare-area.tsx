"use client";

import { useEffect, useState, type Ref } from "react";

import type { CompareViewMount as CompareViewMountType } from "@/lib/glass-mounts/compare-view";
import type {
  CompareTurn,
  CompareViewHandle,
} from "@/components/chat/compare-view";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import { cn } from "@/lib/utils";
import type { ChatMessage, ModelTier } from "@/lib/types";

export { CompareTierBar as CompareComposerBar } from "@/components/chat/lazy-chat-surfaces";

export interface CompareAreaProps {
  tiers: [ModelTier, ModelTier];
  userMessage: ChatMessage | null;
  turn: CompareTurn | null;
  defaultReasoningOpen: boolean;
  handleRef: Ref<CompareViewHandle>;
  onStreamingChange: (active: boolean) => void;
  isTemporary: boolean;
  statusBannerActive: boolean;
  offline: boolean;
  usageLimit: boolean;
  // Phone Compare later shows one answer at a time. The current view stays
  // two columns at every width.
  layout?: "columns" | "single";
  requireSearchRanForUngrounded?: boolean;
}

export function CompareArea({
  tiers,
  userMessage,
  turn,
  defaultReasoningOpen,
  handleRef,
  onStreamingChange,
  isTemporary,
  statusBannerActive,
  offline,
  usageLimit,
  layout = "columns",
  requireSearchRanForUngrounded = false,
}: CompareAreaProps) {
  void layout;

  // Keep the compare-view mount off the welcome load. The gate treats that
  // name as the compare implementation.
  const [CompareViewMount, setCompareViewMount] = useState<
    typeof CompareViewMountType | null
  >(null);
  useEffect(() => {
    let cancelled = false;
    void import("@/lib/glass-mounts/compare-view").then((mod) => {
      if (!cancelled) setCompareViewMount(() => mod.CompareViewMount);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className={cn(
        "relative min-h-0 flex-1 overflow-y-auto overscroll-contain pr-[env(safe-area-inset-right)] pb-[calc(var(--bottom-inset)+12rem)] pl-[env(safe-area-inset-left)]",
        CHAT_CHROME_PAD_CLASS,
      )}
      style={topChromePaddingStyle("compare", {
        isTemporary,
        statusBannerActive,
        offline,
        usageLimit,
      })}
    >
      {CompareViewMount ? (
        <CompareViewMount
          tiers={tiers}
          userMessage={userMessage}
          turn={turn}
          defaultReasoningOpen={defaultReasoningOpen}
          handleRef={handleRef}
          onStreamingChange={onStreamingChange}
          requireSearchRanForUngrounded={requireSearchRanForUngrounded}
        />
      ) : null}
    </div>
  );
}
