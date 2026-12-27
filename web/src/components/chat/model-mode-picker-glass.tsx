"use client";

import { Check, ChevronDown, ChevronsUpDown } from "lucide-react";
import {
  useRef,
  type ComponentProps,
  type ComponentType,
  type JSX,
  type KeyboardEvent,
} from "react";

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
  const radioRefs = useRef<Array<HTMLElement | null>>([]);
  const selectedIndex = Math.max(
    0,
    tiers.findIndex((item) => item.id === selectedTierId),
  );

  const selectRadio = (index: number): void => {
    const next = tiers[index];
    if (!next) return;
    onSelectTier(next.id);
    radioRefs.current[index]?.focus();
  };

  return (
    <>
      <section className="g-grp">
        <div role="radiogroup" aria-label="Model">
          <CardGlass>
            {tiers.map((item, index) => {
              const selected = item.id === selectedTierId;
              const price = selected ? tierPriceCaption(item) : "";
              return (
                <CardRowGlass
                  key={item.id}
                  as="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={index === selectedIndex ? 0 : -1}
                  ref={(node: HTMLElement | null) => {
                    radioRefs.current[index] = node;
                  }}
                  onClick={() => onSelectTier(item.id)}
                  onKeyDown={(event) => {
                    moveModelRadio(event, index, tiers.length, selectRadio);
                  }}
                >
                  <span className="g-model-copy">
                    <span className="g-model-name">{item.label}</span>
                    <span className="g-model-sub">
                      {tierDescription(item, tiers)}
                    </span>
                    {price ? (
                      <span className="g-model-price">{price}</span>
                    ) : null}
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

function moveModelRadio(
  event: KeyboardEvent<HTMLElement>,
  index: number,
  count: number,
  selectIndex: (next: number) => void,
): void {
  let next = index;
  switch (event.key) {
    case "ArrowDown":
    case "ArrowRight":
      next = (index + 1) % count;
      break;
    case "ArrowUp":
    case "ArrowLeft":
      next = (index - 1 + count) % count;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = count - 1;
      break;
    default:
      return;
  }
  event.preventDefault();
  selectIndex(next);
}

function tierDescription(tier: ModelTier, tiers: ModelTier[]): string {
  if (tier.id === "auto") return tier.description;
  const fast = tiers.find((item) => item.id === "fast");
  const sameAsFast =
    tier.id === "smart" &&
    Boolean(fast?.modelLabel) &&
    fast?.modelLabel === tier.modelLabel;
  const extra = sameAsFast
    ? " Same model as Fast, but it thinks before it answers."
    : "";
  return tier.description + extra;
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
