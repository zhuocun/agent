"use client";

import { useEffect, useState, type ComponentType } from "react";

import { useGlassAttr } from "@/lib/use-glass-attr";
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
}

export function ResearchArea(props: ResearchAreaProps) {
  const glass = useGlassAttr();
  const [Glass, setGlass] = useState<ComponentType<ResearchAreaProps> | null>(
    null,
  );

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/research-area-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.ResearchAreaGlass);
      })
      .catch(() => {
        // Keep the current empty research slot when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass) {
    const View = Glass;
    return <View {...props} />;
  }
  void props;
  return null;
}
