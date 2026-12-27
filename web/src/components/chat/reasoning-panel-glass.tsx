"use client";

import type { ComponentProps, ComponentType } from "react";

import type { ReasoningPanel } from "@/components/chat/reasoning-panel";

export function ReasoningPanelGlass({
  current: Current,
  ...props
}: ComponentProps<typeof ReasoningPanel> & {
  current: ComponentType<ComponentProps<typeof ReasoningPanel>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="reasoning-panel-glass" />
      <Current {...props} />
    </>
  );
}
