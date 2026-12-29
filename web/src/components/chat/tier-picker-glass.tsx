"use client";

import { Check, ChevronDown } from "lucide-react";
import { useRef, type JSX, type KeyboardEvent } from "react";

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
  const radioRefs = useRef<Array<HTMLElement | null>>([]);
  const selectedIndex = Math.max(
    0,
    tiers.findIndex((tier) => tier.id === selectedId),
  );

  const selectRadio = (index: number): void => {
    const next = tiers[index];
    if (!next) return;
    handleSelect(next.id);
    radioRefs.current[index]?.focus();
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
          <div className="g-model-pane" data-tier-picker-pane="">
            <section className="g-grp">
              <div role="radiogroup" aria-label="Model">
                <CardGlass>
                  {tiers.map((tier, index) => {
                    const isSelected = tier.id === selectedId;
                    return (
                      <CardRowGlass
                        key={tier.id}
                        as="button"
                        role="radio"
                        aria-checked={isSelected}
                        tabIndex={index === selectedIndex ? 0 : -1}
                        ref={(node: HTMLElement | null) => {
                          radioRefs.current[index] = node;
                        }}
                        onClick={() => handleSelect(tier.id)}
                        onKeyDown={(event) => {
                          moveModelRadio(
                            event,
                            index,
                            tiers.length,
                            selectRadio,
                          );
                        }}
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
