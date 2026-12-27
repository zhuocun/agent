"use client";

import { Check, ChevronDown, ChevronsUpDown } from "lucide-react";
import type { ComponentProps, ComponentType, JSX } from "react";

import type {
  ModelModePicker,
  ModelModePickerProps,
} from "@/components/chat/model-mode-picker";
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
import { haptic } from "@/lib/use-haptic";
import type {
  ModelTier,
  ModelTierId,
  ProviderTierOption,
  ReasoningEffort,
  ReasoningEffortId,
} from "@/lib/types";

import "./welcome-picker-glass.css";

export function ModelModePickerGlass({
  current: Current,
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
  disabled,
}: ModelModePickerProps & {
  current: ComponentType<ComponentProps<typeof ModelModePicker>>;
}): JSX.Element {
  void Current;
  const tier = tiers.find((item) => item.id === selectedTierId) ?? tiers[0];
  const provider =
    providerOptions.find((item) => item.providerId === selectedProviderId) ??
    providerOptions.find((item) => item.status === "available") ??
    providerOptions[0];
  const effort =
    efforts.find((item) => item.id === selectedEffortId) ?? efforts[0];
  const availableProviderCount = providerOptions.filter(
    (item) => item.status === "available",
  ).length;
  const showProviderPicker = availableProviderCount > 1;
  const providerLabel =
    showProviderPicker && provider?.providerId ? provider.label : undefined;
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
    <>
      <span hidden data-glass-mount="model-mode-picker-glass" />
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
              onSelectTier={handleSelectTier}
              provider={provider}
              providerOptions={providerOptions}
              showProviderPicker={showProviderPicker}
              onSelectProvider={handleSelectProvider}
              efforts={efforts}
              selectedEffortId={selectedEffortId}
              effortSupported={effortSupported}
              onSelectEffort={handleSelectEffort}
            />
          </div>
        </PopoverGlassContent>
      </PopoverGlass>
    </>
  );
}

function ModelPane({
  tiers,
  selectedTierId,
  onSelectTier,
  provider,
  providerOptions,
  showProviderPicker,
  onSelectProvider,
  efforts,
  selectedEffortId,
  effortSupported,
  onSelectEffort,
}: {
  tiers: ModelTier[];
  selectedTierId: ModelTierId;
  onSelectTier: (id: ModelTierId) => void;
  provider: ProviderTierOption | undefined;
  providerOptions: ProviderTierOption[];
  showProviderPicker: boolean;
  onSelectProvider: (id: string) => void;
  efforts: ReasoningEffort[];
  selectedEffortId: ReasoningEffortId;
  effortSupported: boolean;
  onSelectEffort: (id: string) => void;
}): JSX.Element {
  const effort =
    efforts.find((item) => item.id === selectedEffortId) ?? efforts[0];
  const filesOk = provider?.supportsAttachments === true;
  const policy = provider?.dataPolicy?.policyLabel;
  const providerFoot = [
    policy,
    filesOk ? "Accepts files." : "Doesn't accept files.",
  ]
    .filter(Boolean)
    .join(" ");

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
                      {tierNote(item, selected, tiers)}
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
            <MenuGlass>
              <MenuGlassTrigger
                render={
                  <CardRowGlass as="button" aria-label="Provider">
                    <span className="g-model-copy">
                      <span className="g-model-name">Provider</span>
                    </span>
                    <span className="g-model-value">
                      {provider?.label ?? ""}
                    </span>
                    <ChevronsUpDown
                      aria-hidden
                      className="g-model-pick-chev"
                      size={17}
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
          </CardGlass>
          {providerFoot ? <p className="g-ft">{providerFoot}</p> : null}
        </section>
      ) : policy ? (
        <section className="g-grp">
          <p className="g-ft">{providerFoot}</p>
        </section>
      ) : null}
    </>
  );
}

function tierNote(
  tier: ModelTier,
  selected: boolean,
  tiers: ModelTier[],
): string {
  if (tier.id === "auto") return tier.description;
  const fast = tiers.find((item) => item.id === "fast");
  const sameAsFast =
    tier.id === "smart" &&
    Boolean(fast?.modelLabel) &&
    fast?.modelLabel === tier.modelLabel;
  const extra = sameAsFast
    ? " Same model as Fast, but it thinks before it answers."
    : "";
  const price = selected ? tierPriceCaption(tier) : "";
  return [tier.description + extra, price].filter(Boolean).join(" ");
}

function formatRate(value: number): string {
  return `$${value.toFixed(value >= 0.01 ? 2 : 3)}`;
}

function tierPriceCaption(tier: ModelTier): string {
  if (!tier.listPriceInPerM && !tier.listPriceOutPerM) {
    return tier.modelLabel;
  }
  const price = `${formatRate(tier.listPriceInPerM)} in, ${formatRate(tier.listPriceOutPerM)} out per million tokens`;
  return [tier.modelLabel, price].filter(Boolean).join(" · ");
}

function providerDescription(provider: ProviderTierOption): string {
  if (provider.status === "pending") return "Coming soon.";
  if (provider.status === "unavailable") return "Unavailable.";
  return provider.dataPolicy?.policyLabel ?? "Available for this turn.";
}
