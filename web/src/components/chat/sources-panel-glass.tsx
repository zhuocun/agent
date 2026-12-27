"use client";

import { forwardRef, type ComponentProps } from "react";

import {
  SourcesPanel,
  type SourcesPanelHandle,
} from "@/components/chat/sources-panel";

export const SourcesPanelGlass = forwardRef<
  SourcesPanelHandle,
  ComponentProps<typeof SourcesPanel>
>(function SourcesPanelGlass(props, ref) {
  return <SourcesPanel {...props} ref={ref} />;
});
