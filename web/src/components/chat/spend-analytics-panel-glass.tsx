"use client";

import { SpendAnalyticsPanel } from "@/components/chat/spend-analytics-panel";
import type { ComponentProps } from "react";

export function SpendAnalyticsPanelGlass(props: ComponentProps<typeof SpendAnalyticsPanel>) {
  return <SpendAnalyticsPanel {...props} />;
}
