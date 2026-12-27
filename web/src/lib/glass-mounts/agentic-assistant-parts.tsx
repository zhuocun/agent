"use client";

import type { ComponentProps } from "react";

import { AgenticAssistantParts } from "@/components/chat/agentic-assistant-parts";
import { GlassSeam } from "@/lib/glass-seam";

export function AgenticAssistantPartsMount(
  props: ComponentProps<typeof AgenticAssistantParts>,
) {
  return (
    <GlassSeam
      surface="agentic-assistant-parts"
      Current={AgenticAssistantParts}
      props={props}
    />
  );
}
