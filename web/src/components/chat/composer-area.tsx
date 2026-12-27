"use client";

import type { Ref } from "react";

import { Composer, type ComposerHandle } from "@/components/chat/composer";
import { ModelModePicker } from "@/components/chat/model-mode-picker";
import { TypingIndicator } from "@/components/chat/typing-indicator";
import { WelcomeScreen } from "@/components/chat/welcome-screen";
import {
  CHAT_CHROME_PAD_CLASS,
  topChromePaddingStyle,
} from "@/lib/chat-chrome-padding";
import type { ComposerDraft, DraftTools } from "@/lib/offline-store";
import { REASONING_EFFORTS } from "@/lib/reasoning-efforts";
import type { ComposerSearchState } from "@/lib/composer-search-state";
import { cn } from "@/lib/utils";
import type {
  AttachmentPart,
  ModelTier,
  ModelTierId,
  PromptSuggestion,
  ProviderTierOption,
  ReasoningEffortId,
} from "@/lib/types";

export interface ComposerWelcomeProps {
  userName?: string;
  exiting: boolean;
  suggestions: PromptSuggestion[];
  compact: boolean;
  isTemporary: boolean;
  statusBannerActive: boolean;
  offline: boolean;
  usageLimit: boolean;
  onPromptSelect: (text: string) => void;
  onConnect: () => void;
}

export function ComposerWelcome({
  userName,
  exiting,
  suggestions,
  compact,
  isTemporary,
  statusBannerActive,
  offline,
  usageLimit,
  onPromptSelect,
  onConnect,
}: ComposerWelcomeProps) {
  return (
    <div
      className={cn(
        "relative min-h-0 flex-1 overflow-y-auto overscroll-contain pr-[env(safe-area-inset-right)] pb-[calc(var(--bottom-inset)+20rem)] pl-[env(safe-area-inset-left)] md:pb-[calc(var(--bottom-inset)+12rem)]",
        CHAT_CHROME_PAD_CLASS,
      )}
      style={topChromePaddingStyle("welcome", {
        isTemporary,
        statusBannerActive,
        offline,
        usageLimit,
      })}
    >
      <WelcomeScreen
        userName={userName}
        exiting={exiting}
        onPromptSelect={onPromptSelect}
        suggestions={suggestions}
        onConnect={onConnect}
        compact={compact}
      />
      {exiting ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--bottom-inset)+10rem)] flex justify-center">
          <TypingIndicator />
        </div>
      ) : null}
    </div>
  );
}

export interface ComposerAreaProps {
  composerRef: Ref<ComposerHandle>;
  isStreaming: boolean;
  onSend: (
    text: string,
    attachments: AttachmentPart[],
    turnGeneration: number,
  ) => void;
  onStop: () => void;
  readTurnGeneration: () => number;
  draftKey: string | null;
  carryDraftToKey: boolean;
  persistDrafts: boolean;
  draftPersistence: "off" | "memory" | "persist";
  draftTools: DraftTools;
  onRestoreDraftTools: (tools: DraftTools) => void;
  onDraftChange: (draft: ComposerDraft | null) => void;
  onDraftSaveIssue: (
    result: "quota" | "quota-text-only" | "unavailable",
  ) => void;
  onPrebootHandover?: () => void;
  sendOnEnter: boolean;
  sendBlockedReason: string | null;
  supportsAttachments: boolean;
  supportsVision: boolean;
  estimateTier: ModelTier | undefined;
  heroGlow: boolean;
  tiers: ModelTier[];
  selectedTierId: ModelTierId;
  onSelectTier: (id: ModelTierId) => void;
  providerOptions: ProviderTierOption[];
  selectedProviderId: string | undefined;
  onSelectProvider: (id: string) => void;
  selectedEffortId: ReasoningEffortId;
  onSelectEffort: (id: ReasoningEffortId) => void;
  effortSupported: boolean;
  searchEnabled: boolean;
  onToggleSearch: (next: boolean) => void;
  searchUnavailableReason?: "guest" | null;
  onRequestSignIn?: () => void;
  deepResearchUnavailableReason?: "guest" | null;
  // New-composer state for the screen worker. The current picker ignores it.
  composerSearch?: ComposerSearchState;
  jsonModeEnabled: boolean;
  onToggleJsonMode: (next: boolean) => void;
  showDeepResearch: boolean;
  deepResearchEnabled: boolean;
  onToggleDeepResearch: (next: boolean) => void;
  // The thread owner resets JSON Output and Deep Research after send when
  // the glass flag is on. Web Search stays as the reader left it.
  resetToolsAfterSend?: boolean;
  appReady?: boolean;
}

export function ComposerArea({
  composerRef,
  tiers,
  selectedTierId,
  onSelectTier,
  providerOptions,
  selectedProviderId,
  onSelectProvider,
  selectedEffortId,
  onSelectEffort,
  effortSupported,
  searchEnabled,
  onToggleSearch,
  searchUnavailableReason = null,
  onRequestSignIn,
  deepResearchUnavailableReason = null,
  composerSearch,
  jsonModeEnabled,
  onToggleJsonMode,
  showDeepResearch,
  deepResearchEnabled,
  onToggleDeepResearch,
  resetToolsAfterSend = false,
  appReady = true,
  ...composerProps
}: ComposerAreaProps) {
  void resetToolsAfterSend;
  void composerSearch;
  const pickerTiers: ModelTier[] =
    tiers.length > 0
      ? tiers
      : [
          {
            id: "auto",
            label: "Auto",
            description: "",
            speedHint: "balanced",
            costHint: "medium",
            contextHint: "",
            modelLabel: "",
            supportsWebSearch: false,
            listPriceInPerM: 0,
            listPriceOutPerM: 0,
            supportsAttachments: false,
            providerRouteStatus: "available",
            defaultRouteEligible: true,
            dataPolicy: null,
            providerId: "auto",
            providerLabel: "Auto",
          },
        ];

  return (
    <Composer
      ref={composerRef}
      {...composerProps}
      appReady={appReady}
      resetToolsAfterSend={resetToolsAfterSend}
      modelPicker={
        <ModelModePicker
          disabled={!appReady}
          tiers={pickerTiers}
          selectedTierId={selectedTierId}
          onSelectTier={onSelectTier}
          providerOptions={providerOptions}
          selectedProviderId={selectedProviderId}
          onSelectProvider={onSelectProvider}
          efforts={REASONING_EFFORTS}
          selectedEffortId={selectedEffortId}
          onSelectEffort={onSelectEffort}
          effortSupported={effortSupported}
          searchEnabled={searchEnabled}
          onToggleSearch={onToggleSearch}
          searchUnavailableReason={searchUnavailableReason}
          onRequestSignIn={onRequestSignIn}
          deepResearchUnavailableReason={deepResearchUnavailableReason}
          jsonModeEnabled={jsonModeEnabled}
          onToggleJsonMode={onToggleJsonMode}
          showDeepResearch={showDeepResearch}
          deepResearchEnabled={deepResearchEnabled}
          onToggleDeepResearch={onToggleDeepResearch}
        />
      }
    />
  );
}
