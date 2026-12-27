"use client";

import { useEffect } from "react";

import { AgenticAssistantPartsGlass } from "@/components/chat/agentic-assistant-parts-glass";
import { PublicAttributionRowGlass } from "@/components/share/public-attribution-row-glass";
import { PublicConversationView } from "@/components/share/public-conversation-view";
import type { ComponentProps } from "react";

export function PublicConversationViewGlass(
  props: ComponentProps<typeof PublicConversationView>,
) {
  useEffect(() => {
    void import("@/styles/glass-full-pages.css");
  }, []);
  return (
    <>
      <span hidden data-glass-mount="public-conversation-view-glass" />
      <PublicConversationView
      {...props}
      AttributionComponent={PublicAttributionRowGlass}
      AgenticPartsComponent={AgenticAssistantPartsGlass}
    />
    </>
  );
}
