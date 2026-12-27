"use client";

import type { ComponentProps } from "react";

import { ToolGroupPanel } from "@/components/chat/tool-group-panel";
import { GlassSeam } from "@/lib/glass-seam";

export function ToolGroupPanelMount(
  props: ComponentProps<typeof ToolGroupPanel>,
) {
  return (
    <GlassSeam
      surface="tool-group-panel"
      Current={ToolGroupPanel}
      props={props}
    />
  );
}
