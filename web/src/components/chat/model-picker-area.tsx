"use client";

import { useRef, type ComponentType } from "react";

import {
  ModelModePicker,
  type ModelModePickerProps,
} from "@/components/chat/model-mode-picker";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";
import { useSwapWhenIdle } from "@/lib/use-swap-when-idle";

export type ModelPickerAreaProps = ModelModePickerProps;

export function ModelPickerArea(props: ModelPickerAreaProps) {
  const Glass = (useGlassArea("model-mode-picker") as ComponentType<
        ModelPickerAreaProps & { current: typeof ModelModePicker }
      > | null);

  const markerRef = useRef<HTMLSpanElement>(null);
  // Swapping under a pressed or open picker would close it.
  const ready = useSwapWhenIdle(Glass, markerRef);

  if (Glass && ready) {
    const View = Glass;
    return <View current={ModelModePicker} {...props} />;
  }
  // The fragment stays when the marker appears, so the picker is not remounted.
  return (
    <>
      <ModelModePicker {...props} />
      {Glass ? <span hidden ref={markerRef} /> : null}
    </>
  );
}
