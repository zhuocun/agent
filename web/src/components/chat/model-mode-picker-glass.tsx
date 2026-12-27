"use client";

import { Check, ChevronDown, ChevronsUpDown } from "lucide-react";
import { useState, type JSX, type ReactNode } from "react";

import type { ModelModePickerProps } from "@/components/chat/model-mode-picker";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import {
  PopoverGlass,
  PopoverGlassContent,
  PopoverGlassTrigger,
} from "@/components/ui/popover-glass";
import { SegmentGlass } from "@/components/ui/segment-glass";
import { SwitchGlass } from "@/components/ui/switch-glass";
import { haptic } from "@/lib/use-haptic";
import type {
  ModelTier,
  ModelTierId,
  ProviderDataPolicy,
  ProviderTierOption,
  ReasoningEffort,
  ReasoningEffortId,
} from "@/lib/types";

import "./welcome-picker-glass.css";

export function ModelModePickerGlass({
  tiers,
  selectedTierId,
  onSelectTier,
  providerOptions,
  selectedProviderId,
  onSelectProvider,
  efforts,
  selectedEffortId,
  onSelectEffort,
  effortSupported = true,
  searchEnabled,
  onToggleSearch,
  jsonModeEnabled,
  onToggleJsonMode,
  showDeepResearch = false,
  deepResearchEnabled = false,
  onToggleDeepResearch,
  disabled,
}: ModelModePickerProps): JSX.Element {
  const tier = tiers.find((item) => item.id === selectedTierId) ?? tiers[0];
  const cheapestTierId = cheapestAvailableTierId(tiers);
  const provider =
    providerOptions.find((item) => item.providerId === selectedProviderId) ??
    providerOptions.find((item) => item.status === "available") ??
    providerOptions[0];
  const effort = efforts.find((item) => item.id === selectedEffortId) ?? efforts[0];
  const showWebSearch = tier?.supportsWebSearch === true;
  const availableProviderCount = providerOptions.filter(
    (item) => item.status === "available",
  ).length;
  const showProviderPicker = availableProviderCount > 1;
  const providerLabel =
    showProviderPicker && provider?.providerId ? provider.label : undefined;
  const dataPolicy = provider?.dataPolicy ?? tier?.dataPolicy ?? null;
  const triggerLabel = `Model ${tier?.label}${
    providerLabel ? ` on ${providerLabel}` : ""
  }, reasoning ${effort?.label}. Change.`;

  const handleSelectTier = (id: ModelTierId): void => {
    haptic("selection");
    onSelectTier(id);
  };
  const handleSelectProvider = (id: string): void => {
    haptic("selection");
    onSelectProvider(id);
  };
  const handleSelectEffort = (id: string): void => {
    haptic("selection");
    onSelectEffort(id as ReasoningEffortId);
  };

  return (
    <PopoverGlass sheet>
      <PopoverGlassTrigger
        disabled={disabled}
        render={
          <button
            type="button"
            dir="ltr"
            aria-label={triggerLabel}
            data-testid="model-mode-trigger"
            className="g-model-pill"
          >
            <span className="g-model-pill-label">{tier?.label}</span>
            <ChevronDown
              aria-hidden
              className="g-model-chev rtl-flip"
              size={17}
            />
          </button>
        }
      />
      <PopoverGlassContent title="Model">
        <div className="g-model-pane">
          <ModelPane
            tiers={tiers}
            selectedTierId={selectedTierId}
            cheapestTierId={cheapestTierId}
            onSelectTier={handleSelectTier}
            provider={provider}
            providerOptions={providerOptions}
            showProviderPicker={showProviderPicker}
            onSelectProvider={handleSelectProvider}
            efforts={efforts}
            selectedEffortId={selectedEffortId}
            effortSupported={effortSupported}
            onSelectEffort={handleSelectEffort}
            dataPolicy={dataPolicy}
            showWebSearch={showWebSearch}
            searchEnabled={searchEnabled}
            onToggleSearch={onToggleSearch}
            jsonModeEnabled={jsonModeEnabled}
            onToggleJsonMode={onToggleJsonMode}
            showDeepResearch={showDeepResearch}
            deepResearchEnabled={deepResearchEnabled}
            onToggleDeepResearch={onToggleDeepResearch}
          />
        </div>
      </PopoverGlassContent>
    </PopoverGlass>
  );
}

function ModelPane({
  tiers,
  selectedTierId,
  cheapestTierId,
  onSelectTier,
  provider,
  providerOptions,
  showProviderPicker,
  onSelectProvider,
  efforts,
  selectedEffortId,
  effortSupported,
  onSelectEffort,
  dataPolicy,
  showWebSearch,
  searchEnabled,
  onToggleSearch,
  jsonModeEnabled,
  onToggleJsonMode,
  showDeepResearch,
  deepResearchEnabled,
  onToggleDeepResearch,
}: {
  tiers: ModelTier[];
  selectedTierId: ModelTierId;
  cheapestTierId: ModelTierId | null;
  onSelectTier: (id: ModelTierId) => void;
  provider: ProviderTierOption | undefined;
  providerOptions: ProviderTierOption[];
  showProviderPicker: boolean;
  onSelectProvider: (id: string) => void;
  efforts: ReasoningEffort[];
  selectedEffortId: ReasoningEffortId;
  effortSupported: boolean;
  onSelectEffort: (id: string) => void;
  dataPolicy: ProviderDataPolicy | null;
  showWebSearch: boolean;
  searchEnabled: boolean;
  onToggleSearch: (next: boolean) => void;
  jsonModeEnabled: boolean;
  onToggleJsonMode: (next: boolean) => void;
  showDeepResearch: boolean;
  deepResearchEnabled: boolean;
  onToggleDeepResearch?: (next: boolean) => void;
}): JSX.Element {
  const effort =
    efforts.find((item) => item.id === selectedEffortId) ?? efforts[0];
  const showTools =
    showWebSearch ||
    (showDeepResearch && onToggleDeepResearch) ||
    true;

  return (
    <>
      <section className="g-grp">
        <div role="radiogroup" aria-label="Model">
          <CardGlass>
            {tiers.map((item) => {
              const selected = item.id === selectedTierId;
              return (
                <CardRowGlass
                  key={item.id}
                  as="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={item.label}
                  onClick={() => onSelectTier(item.id)}
                >
                  <span className="g-model-copy">
                    <span className="g-model-name">{item.label}</span>
                    <span className="g-model-sub">
                      {tierNote(item, selected, item.id === cheapestTierId)}
                    </span>
                  </span>
                  <span className="g-model-check" aria-hidden="true">
                    {selected ? <Check size={20} /> : null}
                  </span>
                </CardRowGlass>
              );
            })}
          </CardGlass>
        </div>
      </section>

      {effortSupported ? (
        <section className="g-grp">
          <h3>Reasoning</h3>
          <SegmentGlass
            label="Reasoning"
            value={selectedEffortId}
            options={efforts.map((item) => ({
              value: item.id,
              label: item.label,
            }))}
            onChange={onSelectEffort}
          />
          {effort?.description ? (
            <p className="g-ft">{effort.description}</p>
          ) : null}
        </section>
      ) : null}

      {showProviderPicker ? (
        <section className="g-grp">
          <CardGlass>
            <ProviderPick
              provider={provider}
              providerOptions={providerOptions}
              onSelectProvider={onSelectProvider}
            />
          </CardGlass>
          {provider ? (
            <p className="g-ft">
              {providerFoot(provider)}
            </p>
          ) : null}
        </section>
      ) : dataPolicy ? (
        <section className="g-grp">
          <p className="g-ft">{dataPolicy.policyLabel}</p>
        </section>
      ) : null}

      {showTools ? (
        <section className="g-grp g-model-tools">
          <CardGlass>
            {showWebSearch ? (
              <ToolRow
                label="Web search"
                description="Ground answers with a live web search."
                checked={searchEnabled}
                onToggle={onToggleSearch}
                testId="web-search-toggle"
              />
            ) : null}
            {showDeepResearch && onToggleDeepResearch ? (
              <ToolRow
                label="Deep Research"
                description="Fan out parallel research agents and synthesize their findings."
                checked={deepResearchEnabled}
                onToggle={onToggleDeepResearch}
                testId="deep-research-toggle"
              />
            ) : null}
            <ToolRow
              label="JSON output"
              description="Ask the model to reply with a JSON object."
              checked={jsonModeEnabled}
              onToggle={onToggleJsonMode}
              testId="json-mode-toggle"
            />
          </CardGlass>
        </section>
      ) : null}
    </>
  );
}

function ProviderPick({
  provider,
  providerOptions,
  onSelectProvider,
}: {
  provider: ProviderTierOption | undefined;
  providerOptions: ProviderTierOption[];
  onSelectProvider: (id: string) => void;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <MenuGlass open={open} onOpenChange={setOpen}>
      <MenuGlassTrigger
        render={
          <CardRowGlass
            as="button"
            aria-haspopup="menu"
            aria-label={`Provider, ${provider?.label ?? "Choose"}`}
          >
            <span className="g-model-copy">
              <span className="g-model-name">Provider</span>
            </span>
            <span className="g-model-value">{provider?.label}</span>
            <ChevronsUpDown
              aria-hidden
              className="g-model-pick-chev"
              size={15}
            />
          </CardRowGlass>
        }
      />
      <MenuGlassContent width={280}>
        <MenuGlassRadioGroup
          value={provider?.providerId}
          onValueChange={(value) => {
            if (typeof value === "string") onSelectProvider(value);
          }}
        >
          {providerOptions.map((item) => (
            <MenuGlassRadioItem
              key={item.providerId}
              value={item.providerId}
              disabled={item.status !== "available"}
              subtitle={providerDescription(item)}
            >
              {item.label}
            </MenuGlassRadioItem>
          ))}
        </MenuGlassRadioGroup>
      </MenuGlassContent>
    </MenuGlass>
  );
}

function ToolRow({
  label,
  description,
  checked,
  onToggle,
  testId,
}: {
  label: string;
  description: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
  testId: string;
}): JSX.Element {
  return (
    <CardRowGlass>
      <span className="g-model-copy">
        <span className="g-model-name">{label}</span>
        <span className="g-model-sub">{description}</span>
      </span>
      <SwitchGlass
        checked={checked}
        onCheckedChange={onToggle}
        aria-label={`${label}: ${checked ? "on" : "off"}`}
        data-testid={testId}
      />
    </CardRowGlass>
  );
}

function tierNote(
  tier: ModelTier,
  selected: boolean,
  cheapest: boolean,
): ReactNode {
  const parts = [
    tier.description,
    selected ? tierMeta(tier) : "",
    cheapest ? "Cheapest" : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

function formatRate(value: number): string {
  return `$${value.toFixed(value >= 0.01 ? 2 : 3)}`;
}

function tierPriceCaption(tier: ModelTier): string {
  if (!tier.listPriceInPerM) return "";
  const offPeak = `${formatRate(tier.listPriceInPerM)} in / ${formatRate(tier.listPriceOutPerM)} out`;
  if (tier.providerId === "deepseek") {
    const peakIn = tier.listPriceInPerM * 2;
    const peakOut = tier.listPriceOutPerM * 2;
    return `Off-peak ${offPeak} · Peak ${formatRate(peakIn)} / ${formatRate(peakOut)} per 1M`;
  }
  return `${offPeak} per 1M`;
}

function tierMeta(tier: ModelTier): string {
  return [tier.modelLabel, tier.supportsAttachments ? "Attachments" : "", tierPriceCaption(tier)]
    .filter(Boolean)
    .join(" · ");
}

function cheapestAvailableTierId(tiers: ModelTier[]): ModelTierId | null {
  let best: { id: ModelTierId; price: number } | null = null;
  for (const tier of tiers) {
    if (tier.id === "auto") continue;
    if (tier.providerRouteStatus !== "available") continue;
    const price = tier.listPriceInPerM + tier.listPriceOutPerM;
    if (price <= 0) continue;
    if (best === null || price < best.price) {
      best = { id: tier.id, price };
    }
  }
  return best?.id ?? null;
}

function providerDescription(provider: ProviderTierOption): string {
  if (provider.status === "pending") return "Coming soon.";
  if (provider.status === "unavailable") return "Unavailable.";
  return provider.dataPolicy?.policyLabel ?? "Available for this turn.";
}

function providerFoot(provider: ProviderTierOption): string {
  const policy = provider.dataPolicy?.policyLabel;
  const files = provider.supportsAttachments
    ? "Accepts files."
    : "Doesn't accept files.";
  return [policy, files].filter(Boolean).join(" ");
}
