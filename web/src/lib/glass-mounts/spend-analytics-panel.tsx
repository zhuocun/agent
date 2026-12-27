"use client";

import type { ComponentProps } from "react";

import { SpendAnalyticsPanel } from "@/components/chat/spend-analytics-panel";
import { GlassSeam } from "@/lib/glass-seam";

export function SpendAnalyticsPanelMount(
  props: ComponentProps<typeof SpendAnalyticsPanel>,
) {
  return (
    <GlassSeam
      surface="spend-analytics-panel"
      Current={SpendAnalyticsPanel}
      props={props}
    />
  );
}
