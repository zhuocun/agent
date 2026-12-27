"use client";

import type { ComponentProps } from "react";

import { WebSearchPanel } from "@/components/chat/web-search-panel";
import { GlassSeam } from "@/lib/glass-seam";

export function WebSearchPanelMount(
  props: ComponentProps<typeof WebSearchPanel>,
) {
  return (
    <GlassSeam surface="web-search-panel" Current={WebSearchPanel} props={props} />
  );
}
