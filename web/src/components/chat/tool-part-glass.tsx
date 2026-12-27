"use client";

import type { ComponentProps, ComponentType } from "react";

import type { ToolPartView } from "@/components/chat/tool-part";

export function ToolPartViewGlass({
  current: Current,
  ...props
}: ComponentProps<typeof ToolPartView> & {
  current: ComponentType<ComponentProps<typeof ToolPartView>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="tool-part-glass" />
      <Current {...props} />
    </>
  );
}
