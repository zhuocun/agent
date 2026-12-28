"use client";

import type { ComponentType } from "react";

import {
  useGlassArea,
} from "@/lib/glass-published-areas";
import type {
  AgenticCoercionState,
  RunCostState,
  SubagentActivity,
} from "@/lib/stream-client";
import type { SourceItem } from "@/lib/types";

export interface ResearchAreaProps {
  liveSubagents?: SubagentActivity[];
  liveRunCost?: RunCostState | null;
  agenticCoercion?: AgenticCoercionState | null;
  sources?: SourceItem[];
  detailsOpen?: boolean;
  onDetailsOpenChange?: (open: boolean) => void;
  onStopResearch?: () => void;
  // The chat's message ids, so the glass details can follow their answer.
  messageIds?: string[];
}

export function ResearchArea(props: ResearchAreaProps) {
  const Glass = (useGlassArea("research-area") as ComponentType<ResearchAreaProps> | null);

  if (Glass) {
    const View = Glass;
    return <View {...props} />;
  }
  void props;
  return null;
}
