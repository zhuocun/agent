"use client";

import type { ComponentProps } from "react";

import { ToolPartView } from "@/components/chat/tool-part";
import { GlassSeam } from "@/lib/glass-seam";

export function ToolPartViewMount(props: ComponentProps<typeof ToolPartView>) {
  return <GlassSeam surface="tool-part" Current={ToolPartView} props={props} />;
}
