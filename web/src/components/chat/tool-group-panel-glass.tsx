"use client";

import { ToolGroupPanel } from "@/components/chat/tool-group-panel";
import type { ComponentProps } from "react";

export function ToolGroupPanelGlass(props: ComponentProps<typeof ToolGroupPanel>) {
  return <ToolGroupPanel {...props} />;
}
