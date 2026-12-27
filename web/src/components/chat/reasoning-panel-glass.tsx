"use client";

import { ReasoningPanel } from "@/components/chat/reasoning-panel";
import type { ComponentProps } from "react";

export function ReasoningPanelGlass(props: ComponentProps<typeof ReasoningPanel>) {
  return (
    <>
      <span hidden data-glass-mount="reasoning-panel-glass" />
      <ReasoningPanel {...props} />
    </>
  );
}
