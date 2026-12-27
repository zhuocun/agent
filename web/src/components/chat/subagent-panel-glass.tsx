"use client";

import { SubagentPanel } from "@/components/chat/subagent-panel";
import type { ComponentProps } from "react";

export function SubagentPanelGlass(props: ComponentProps<typeof SubagentPanel>) {
  return <SubagentPanel {...props} />;
}
