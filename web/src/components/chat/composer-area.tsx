"use client";

import { useEffect, useState, type ComponentType, type Ref } from "react";

import { Composer, type ComposerHandle } from "@/components/chat/composer";
import { ModelPickerArea } from "@/components/chat/model-picker-area";
import type { SlashCommandsPopover } from "@/components/chat/slash-commands-popover";
import type { TemplatePickerPopover } from "@/components/chat/template-picker-popover";
import type { ComposerGlassProps } from "@/components/chat/composer-glass";
import type { ComposerDraft, DraftTools } from "@/lib/offline-store";
import { REASONING_EFFORTS } from "@/lib/reasoning-efforts";
import type { ComposerSearchState } from "@/lib/composer-search-state";
import { useGlassAttr } from "@/lib/use-glass-attr";
import type {
  AttachmentPart,
  ModelTier,
  ModelTierId,
  ProviderTierOption,
  ReasoningEffortId,
} from "@/lib/types";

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
  usualCostUsd?: number | null;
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
  usualCostUsd = null,
  appReady = true,
  ...composerProps
}: ComposerAreaProps) {
  const glass = useGlassAttr();
  const [ComposerGlass, setComposerGlass] =
    useState<ComponentType<ComposerGlassProps> | null>(null);
  const [SlashGlass, setSlashGlass] = useState<
    typeof SlashCommandsPopover | undefined
  >(undefined);
  const [TemplateGlass, setTemplateGlass] = useState<
    typeof TemplatePickerPopover | undefined
  >(undefined);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/composer-glass")
      .then((mod) => {
        if (!cancelled) setComposerGlass(() => mod.ComposerGlass);
      })
      .catch(() => {
        // Keep the current composer when the glass chunk fails.
      });
    void import("@/components/chat/slash-commands-popover-glass")
      .then((mod) => {
        if (!cancelled) setSlashGlass(() => mod.SlashCommandsPopoverGlass);
      })
      .catch(() => {
        // Keep the current slash popover when the glass chunk fails.
      });
    void import("@/components/chat/template-picker-popover-glass")
      .then((mod) => {
        if (!cancelled) setTemplateGlass(() => mod.TemplatePickerPopoverGlass);
      })
      .catch(() => {
        // Keep the current template picker when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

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

  const picker = (
    <ModelPickerArea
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
  );

  // Keep one live Composer. The glass file mounts beside it so text, focus,
  // caret, and IME composition survive the flagged chunk arriving.
  return (
    <>
      <Composer
        ref={composerRef}
        {...composerProps}
        appReady={appReady}
        modelPicker={picker}
        SlashCommandsComponent={SlashGlass}
        TemplatePickerComponent={TemplateGlass}
      />
      {glass && ComposerGlass ? (
        <ComposerGlass
          {...composerProps}
          appReady={appReady}
          modelPicker={picker}
          resetToolsAfterSend={resetToolsAfterSend}
          usualCostUsd={usualCostUsd}
          composerSearch={composerSearch}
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
      ) : null}
    </>
  );
}
