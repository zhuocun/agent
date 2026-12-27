"use client";

import type { ComponentType } from "react";

import {
  ModelModePicker,
  type ModelModePickerProps,
} from "@/components/chat/model-mode-picker";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";

export type ModelPickerAreaProps = ModelModePickerProps;

export function ModelPickerArea(props: ModelPickerAreaProps) {
  const Glass = (useGlassArea("model-mode-picker") as ComponentType<
        ModelPickerAreaProps & { current: typeof ModelModePicker }
      > | null);

  if (Glass) {
    const View = Glass;
    return <View current={ModelModePicker} {...props} />;
  }
  return <ModelModePicker {...props} />;
}
