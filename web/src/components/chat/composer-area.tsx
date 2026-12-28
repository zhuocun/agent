"use client";

import {
  createContext,
  useContext,
  type ComponentProps,
  type ComponentType,
  type Ref,
} from "react";

import {
  Composer,
  type ComposerHandle,
  type ComposerSkin,
} from "@/components/chat/composer";
import { SlashCommandsPopover } from "@/components/chat/slash-commands-popover";
import { TemplatePickerPopover } from "@/components/chat/template-picker-popover";
import { ModelPickerArea } from "@/components/chat/model-picker-area";
import type { ComposerGlassProps } from "@/components/chat/composer-glass";
import type { ComposerDraft, DraftTools } from "@/lib/offline-store";
import { REASONING_EFFORTS } from "@/lib/reasoning-efforts";
import type { ComposerSearchState } from "@/lib/composer-search-state";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";
import type {
  AttachmentPart,
  ModelTier,
  ModelTierId,
  ProviderTierOption,
  ReasoningEffortId,
} from "@/lib/types";

type SlashGlassComponent = ComponentType<
  ComponentProps<typeof SlashCommandsPopover> & {
    current: typeof SlashCommandsPopover;
  }
>;
type TemplateGlassComponent = ComponentType<
  ComponentProps<typeof TemplatePickerPopover> & {
    current: typeof TemplatePickerPopover;
  }
>;

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;

// For the glass cost warning: 0.7 token for each Chinese, Japanese or Korean
// character and 1 for every 4 others. Never what is charged.
export function estimateTextTokens(text: string): number {
  const cjk = text.match(CJK)?.length ?? 0;
  return cjk * 0.7 + ([...text].length - cjk) / 4;
}

const ComposerGlassSlotsContext = createContext<{
  slash: SlashGlassComponent | null;
  template: TemplateGlassComponent | null;
}>({ slash: null, template: null });

function SlashCommandsSlot(props: ComponentProps<typeof SlashCommandsPopover>) {
  const slots = useContext(ComposerGlassSlotsContext);
  if (!slots.slash) return <SlashCommandsPopover {...props} />;
  const View = slots.slash;
  return <View current={SlashCommandsPopover} {...props} />;
}

function TemplatePickerSlot(props: ComponentProps<typeof TemplatePickerPopover>) {
  const slots = useContext(ComposerGlassSlotsContext);
  if (!slots.template) return <TemplatePickerPopover {...props} />;
  const View = slots.template;
  return <View current={TemplatePickerPopover} {...props} />;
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
  usualCostUsd?: number | null;
  // Glass only: what Settings says about Web Search, and the size of the
  // conversation that goes out with the next message.
  webSearchDefault?: boolean;
  historyTokens?: number;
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
  webSearchDefault,
  historyTokens,
  appReady = true,
  ...composerProps
}: ComposerAreaProps) {
  const ComposerGlass = (useGlassArea("composer") as ComponentType<ComposerGlassProps> | null);
  const composerSkin = (useGlassArea("composer-skin") as ComposerSkin | null);
  const SlashGlass = (useGlassArea("slash-commands") as SlashGlassComponent | null);
  const TemplateGlass = (useGlassArea("template-picker") as TemplateGlassComponent | null);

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

  // Keep one live Composer. The glass file supplies the skin so text, focus,
  // caret, and IME composition survive the flagged chunk arriving.
  return (
    <ComposerGlassSlotsContext.Provider
      value={{
        slash: SlashGlass,
        template: TemplateGlass,
      }}
    >
      <Composer
        ref={composerRef}
        {...composerProps}
        appReady={appReady}
        modelPicker={picker}
        SlashCommandsComponent={
          SlashGlass ? SlashCommandsSlot : undefined
        }
        TemplatePickerComponent={
          TemplateGlass ? TemplatePickerSlot : undefined
        }
        skin={composerSkin}
      />
      {ComposerGlass
        ? (() => {
            const View = ComposerGlass;
            return (
              <>
                <span
                  hidden
                  data-usual-cost-usd={
                    usualCostUsd == null ? "" : String(usualCostUsd)
                  }
                />
                <View
                  {...composerProps}
                  appReady={appReady}
                  modelPicker={picker}
                  resetToolsAfterSend={resetToolsAfterSend}
                  usualCostUsd={usualCostUsd}
                  webSearchDefault={webSearchDefault}
                  historyTokens={historyTokens}
                  tiers={tiers}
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
              </>
            );
          })()
        : null}
    </ComposerGlassSlotsContext.Provider>
  );
}
