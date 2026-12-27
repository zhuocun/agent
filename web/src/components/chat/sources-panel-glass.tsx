"use client";

import { forwardRef, type ComponentProps } from "react";

import type {
  SourcesPanel,
  SourcesPanelHandle,
} from "@/components/chat/sources-panel";

export const SourcesPanelGlass = forwardRef<
  SourcesPanelHandle,
  ComponentProps<typeof SourcesPanel> & {
    current: typeof SourcesPanel;
  }
>(function SourcesPanelGlass({ current: Current, ...props }, ref) {
  return (
    <>
      <span hidden data-glass-mount="sources-panel-glass" />
      <Current {...props} ref={ref} />
    </>
  );
});
