"use client";

import { forwardRef, type ComponentProps } from "react";

import {
  SourcesPanel,
  type SourcesPanelHandle,
} from "@/components/chat/sources-panel";
import { GlassSeamRef } from "@/lib/glass-seam";

export const SourcesPanelMount = forwardRef<
  SourcesPanelHandle,
  ComponentProps<typeof SourcesPanel>
>(function SourcesPanelMount(props, ref) {
  return (
    <GlassSeamRef
      surface="sources-panel"
      Current={SourcesPanel}
      props={props}
      ref={ref}
    />
  );
});
