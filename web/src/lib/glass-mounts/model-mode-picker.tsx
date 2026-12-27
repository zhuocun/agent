"use client";

import type { ComponentProps } from "react";

import { ModelModePicker } from "@/components/chat/model-mode-picker";
import { useOnDemandGlassSurface } from "@/lib/use-on-demand-glass-surface";

export function ModelModePickerMount(
  props: ComponentProps<typeof ModelModePicker>,
) {
  useOnDemandGlassSurface("model-mode-picker");
  return <ModelModePicker {...props} />;
}
