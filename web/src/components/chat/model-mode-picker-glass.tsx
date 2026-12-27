"use client";

import type { ComponentProps, ComponentType } from "react";

import type { ModelModePicker } from "@/components/chat/model-mode-picker";
import { TierPickerGlass } from "@/components/chat/tier-picker-glass";

export function ModelModePickerGlass({
  current: Current,
  ...props
}: ComponentProps<typeof ModelModePicker> & {
  current: ComponentType<ComponentProps<typeof ModelModePicker>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="model-mode-picker-glass" />
      <span hidden>
        <TierPickerGlass
          tiers={props.tiers}
          selectedId={props.selectedTierId}
          onSelect={props.onSelectTier}
        />
      </span>
      <Current {...props} />
    </>
  );
}
