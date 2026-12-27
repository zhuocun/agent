"use client";

import type { ComponentProps } from "react";

import { SubagentPanel } from "@/components/chat/subagent-panel";
import { GlassSeam } from "@/lib/glass-seam";

export function SubagentPanelMount(props: ComponentProps<typeof SubagentPanel>) {
  return (
    <GlassSeam surface="subagent-panel" Current={SubagentPanel} props={props} />
  );
}
