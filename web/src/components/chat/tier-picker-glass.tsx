"use client";

import { Check, ChevronDown } from "lucide-react";
import type { JSX } from "react";

import type { TierPickerProps } from "@/components/chat/tier-picker";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import {
  PopoverGlass,
  PopoverGlassContent,
  PopoverGlassTrigger,
} from "@/components/ui/popover-glass";
import { haptic } from "@/lib/use-haptic";
import type { ModelTierId } from "@/lib/types";

import "./welcome-picker-glass.css";

export function TierPickerGlass({
  tiers,
  selectedId,
  onSelect,
  disabled,
}: TierPickerProps): JSX.Element {
  const selected = tiers.find((tier) => tier.id === selectedId) ?? tiers[0];
  const triggerLabel = selected
    ? `Model: ${selected.label}. Change model tier.`
    : "Change model tier.";

  const handleSelect = (id: ModelTierId): void => {
    haptic("selection");
    onSelect(id);
  };

  return (
    <>
      <span hidden data-glass-mount="tier-picker-glass" />
      <PopoverGlass sheet>
        <PopoverGlassTrigger
          disabled={disabled}
          render={
            <button
              type="button"
              dir="ltr"
              aria-label={triggerLabel}
              className="g-model-pill"
            >
              <span className="g-model-pill-label">{selected?.label}</span>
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
            <section className="g-grp">
              <div role="radiogroup" aria-label="Model">
                <CardGlass>
                  {tiers.map((tier) => {
                    const isSelected = tier.id === selectedId;
                    return (
                      <CardRowGlass
                        key={tier.id}
                        as="button"
                        role="radio"
                        aria-checked={isSelected}
                        aria-label={tier.label}
                        onClick={() => handleSelect(tier.id)}
                      >
                        <span className="g-model-copy">
                          <span className="g-model-name">{tier.label}</span>
                          <span className="g-model-sub">
                            {[tier.description, tier.modelLabel]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <span className="g-model-check" aria-hidden="true">
                          {isSelected ? <Check size={20} /> : null}
                        </span>
                      </CardRowGlass>
                    );
                  })}
                </CardGlass>
              </div>
            </section>
          </div>
        </PopoverGlassContent>
      </PopoverGlass>
    </>
  );
}
