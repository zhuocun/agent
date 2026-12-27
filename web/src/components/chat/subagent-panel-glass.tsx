"use client";

import { SubagentPanel } from "@/components/chat/subagent-panel";
import type { ComponentProps } from "react";

export function SubagentPanelGlass(props: ComponentProps<typeof SubagentPanel>) {
  return (
    <>
      <span hidden data-glass-mount="subagent-panel-glass" />
      <SubagentPanel {...props} />
    </>
  );
}
