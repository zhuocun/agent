"use client";

import type { ComponentProps, ComponentType } from "react";

import type { WebSearchPanel } from "@/components/chat/web-search-panel";

export function WebSearchPanelGlass({
  current: Current,
  ...props
}: ComponentProps<typeof WebSearchPanel> & {
  current: ComponentType<ComponentProps<typeof WebSearchPanel>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="web-search-panel-glass" />
      <Current {...props} />
    </>
  );
}
