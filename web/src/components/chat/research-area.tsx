"use client";

import type {
  AgenticCoercionState,
  RunCostState,
  SubagentActivity,
} from "@/lib/stream-client";
import type { SourceItem } from "@/lib/types";

// Area D owns research, tools and sources. Live research still paints inside
// the assistant bubble. This slot is the details-panel mount the redesign
// will fill. It renders nothing today, so the current layout is unchanged.
export interface ResearchAreaProps {
  liveSubagents?: SubagentActivity[];
  liveRunCost?: RunCostState | null;
  agenticCoercion?: AgenticCoercionState | null;
  sources?: SourceItem[];
  detailsOpen?: boolean;
  onDetailsOpenChange?: (open: boolean) => void;
  onStopResearch?: () => void;
}

export function ResearchArea(props: ResearchAreaProps) {
  void props;
  return null;
}
