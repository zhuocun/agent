"use client";

import { AgenticAssistantParts } from "@/components/chat/agentic-assistant-parts";
import type { ComponentProps } from "react";

export function AgenticAssistantPartsGlass(props: ComponentProps<typeof AgenticAssistantParts>) {
  return <AgenticAssistantParts {...props} />;
}
