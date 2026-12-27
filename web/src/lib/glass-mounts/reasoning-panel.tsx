"use client";

import type { ComponentProps } from "react";

import { ReasoningPanel } from "@/components/chat/reasoning-panel";
import { GlassSeam } from "@/lib/glass-seam";

export function ReasoningPanelMount(
  props: ComponentProps<typeof ReasoningPanel>,
) {
  return (
    <GlassSeam surface="reasoning-panel" Current={ReasoningPanel} props={props} />
  );
}
