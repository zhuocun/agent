"use client";

import type { ComponentProps } from "react";

import { TierPicker } from "@/components/chat/tier-picker";
import { GlassSeam } from "@/lib/glass-seam";

export function TierPickerMount(props: ComponentProps<typeof TierPicker>) {
  return <GlassSeam surface="tier-picker" Current={TierPicker} props={props} />;
}
