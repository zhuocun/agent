"use client";

import { useSyncExternalStore, type ComponentType, type Ref } from "react";

import { CompareView } from "@/components/chat/lazy-chat-surfaces";
import type {
  CompareTurn,
  CompareViewHandle,
} from "@/components/chat/compare-view";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";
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
  searchWanted?: boolean;
  offeredTiers?: ModelTier[];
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
  searchWanted?: boolean;
  offeredTiers?: ModelTier[];
};

function subscribeResize(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

// The shell's phone rule.
function isPhoneViewport(): boolean {
  return window.innerWidth < 768 || window.innerHeight < 480;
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
  onExit,
  onSelectTier,
  searchWanted,
  offeredTiers,
}: CompareAreaProps) {
  const Glass = (useGlassArea("area-compare") as ComponentType<
        CompareGlassProps & { current: typeof CompareView }
      > | null);
  const View = Glass;
  const phone = useSyncExternalStore(
    subscribeResize,
    isPhoneViewport,
    () => false,
  );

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
    searchWanted,
    offeredTiers,
  };

  const phonePage = View != null && phone;
  return (
    <div
      className={cn(
        "relative min-h-0 flex-1 overflow-y-auto overscroll-contain pr-[env(safe-area-inset-right)] pb-[calc(var(--bottom-inset)+12rem)] pl-[env(safe-area-inset-left)]",
        CHAT_CHROME_PAD_CLASS,
        View != null && "g-compare-scroll",
        // The phone's Compare page, under the toolbar, composer and scrim.
        phonePage && "g-shell-compare-screen",
      )}
      role={phonePage ? "region" : undefined}
      aria-label={phonePage ? "Compare" : undefined}
      style={topChromePaddingStyle("compare", {
        isTemporary,
        statusBannerActive,
        offline,
        usageLimit,
      })}
    >
      {View ? (
        <View current={CompareView} {...viewProps} />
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
