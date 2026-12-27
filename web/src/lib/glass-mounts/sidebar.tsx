"use client";

import type { ComponentProps } from "react";

import { Sidebar } from "@/components/chat/sidebar";
import { useOnDemandGlassSurface } from "@/lib/use-on-demand-glass-surface";

export function SidebarMount(props: ComponentProps<typeof Sidebar>) {
  useOnDemandGlassSurface("sidebar");
  return <Sidebar {...props} />;
}
