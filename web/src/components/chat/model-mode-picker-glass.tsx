"use client";

import { ModelModePicker } from "@/components/chat/model-mode-picker";
import { TierPickerGlass } from "@/components/chat/tier-picker-glass";
import type { ComponentProps } from "react";

export function ModelModePickerGlass(props: ComponentProps<typeof ModelModePicker>) {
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
      <ModelModePicker {...props} />
    </>
  );
}
