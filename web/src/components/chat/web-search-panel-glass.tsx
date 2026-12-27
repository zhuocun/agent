"use client";

import { WebSearchPanel } from "@/components/chat/web-search-panel";
import type { ComponentProps } from "react";

export function WebSearchPanelGlass(props: ComponentProps<typeof WebSearchPanel>) {
  return (
    <>
      <span hidden data-glass-mount="web-search-panel-glass" />
      <WebSearchPanel {...props} />
    </>
  );
}
