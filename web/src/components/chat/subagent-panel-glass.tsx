"use client";

import type { ComponentProps, ComponentType } from "react";

import type { SubagentPanel } from "@/components/chat/subagent-panel";

export function SubagentPanelGlass({
  current: Current,
  ...props
}: ComponentProps<typeof SubagentPanel> & {
  current: ComponentType<ComponentProps<typeof SubagentPanel>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="subagent-panel-glass" />
      <Current {...props} />
    </>
  );
}
