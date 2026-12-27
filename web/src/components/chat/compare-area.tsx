"use client";

import { useEffect, useState, type ComponentType, type Ref } from "react";

import { CompareView } from "@/components/chat/lazy-chat-surfaces";
import type {
  CompareTurn,
  CompareViewHandle,
} from "@/components/chat/compare-view";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import { useGlassAttr } from "@/lib/use-glass-attr";
import { cn } from "@/lib/utils";
import type { ChatMessage, ModelTier, ModelTierId } from "@/lib/types";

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
  layout?: "columns" | "single";
  requireSearchRanForUngrounded?: boolean;
  onExit?: () => void;
  onSelectTier?: (index: 0 | 1, tierId: ModelTierId) => void;
}

type CompareGlassProps = {
  tiers: [ModelTier, ModelTier];
  userMessage: ChatMessage | null;
  turn: CompareTurn | null;
  defaultReasoningOpen: boolean;
  handleRef: Ref<CompareViewHandle>;
  onStreamingChange: (active: boolean) => void;
  requireSearchRanForUngrounded?: boolean;
  layout?: "columns" | "single";
  onExit?: () => void;
  onSelectTier?: (index: 0 | 1, tierId: ModelTierId) => void;
};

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
  onExit,
  onSelectTier,
}: CompareAreaProps) {
  const glass = useGlassAttr();
  const [Glass, setGlass] = useState<ComponentType<CompareGlassProps> | null>(
    null,
  );

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/compare-view-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.CompareViewGlass);
      })
      .catch(() => {
        // Keep the current Compare view when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  const viewProps: CompareGlassProps = {
    tiers,
    userMessage,
    turn,
    defaultReasoningOpen,
    handleRef,
    onStreamingChange,
    requireSearchRanForUngrounded,
    layout,
    onExit,
    onSelectTier,
  };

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
      {glass && Glass ? (
        <Glass {...viewProps} />
      ) : (
        <CompareView
          tiers={tiers}
          userMessage={userMessage}
          turn={turn}
          defaultReasoningOpen={defaultReasoningOpen}
          handleRef={handleRef}
          onStreamingChange={onStreamingChange}
          requireSearchRanForUngrounded={requireSearchRanForUngrounded}
        />
      )}
    </div>
  );
}
