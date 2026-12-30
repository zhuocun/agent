"use client";

import {
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  type ComponentType,
} from "react";

import {
  ModelModePicker,
  type ModelModePickerProps,
} from "@/components/chat/model-mode-picker";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";
import { ModelChoiceContext } from "@/lib/model-choice";
import { hostInUse, useSwapWhenIdle } from "@/lib/use-swap-when-idle";
import { pressed } from "@/lib/when-no-press";

export type ModelPickerAreaProps = ModelModePickerProps;

const TRIGGER = '[data-testid="model-mode-trigger"]';

export function ModelPickerArea(props: ModelPickerAreaProps) {
  const Glass = (useGlassArea("model-mode-picker") as ComponentType<
        ModelPickerAreaProps & { current: typeof ModelModePicker }
      > | null);

  const markerRef = useRef<HTMLSpanElement>(null);
  const comparing = !!useContext(ModelChoiceContext)?.compare;
  // Where an open picker was swapped out: its focus was outside the composer.
  const openHostRef = useRef<HTMLElement | null>(null);
  // A swap between press and release would drop the click.
  const pressedOn = useCallback((host: HTMLElement) => {
    if (pressed() || host.querySelector(":active")) return true;
    openHostRef.current = host.querySelector(`${TRIGGER}[aria-expanded="true"]`)
      ? host
      : null;
    return false;
  }, []);
  // Swapping under a pressed or open picker would close it. In Compare the old
  // one changes the chat instead of the compared sides, so only a press waits.
  const ready = useSwapWhenIdle(
    Glass,
    markerRef,
    comparing ? pressedOn : hostInUse,
  );
  useLayoutEffect(() => {
    if (!ready) return;
    openHostRef.current
      ?.querySelector<HTMLElement>(TRIGGER)
      ?.focus({ preventScroll: true });
    openHostRef.current = null;
  }, [ready]);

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
