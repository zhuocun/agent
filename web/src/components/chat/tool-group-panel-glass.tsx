"use client";

import type { ComponentProps, ComponentType } from "react";

import type { ToolGroupPanel } from "@/components/chat/tool-group-panel";

export function ToolGroupPanelGlass({
  current: Current,
  ...props
}: ComponentProps<typeof ToolGroupPanel> & {
  current: ComponentType<ComponentProps<typeof ToolGroupPanel>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="tool-group-panel-glass" />
      <Current {...props} />
    </>
  );
}
