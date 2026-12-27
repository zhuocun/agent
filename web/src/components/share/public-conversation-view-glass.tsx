"use client";

import { useEffect } from "react";

import { PublicConversationView } from "@/components/share/public-conversation-view";
import type { ComponentProps } from "react";

export function PublicConversationViewGlass(
  props: ComponentProps<typeof PublicConversationView>,
) {
  useEffect(() => {
    void import("@/styles/glass-full-pages.css");
  }, []);
  return <PublicConversationView {...props} />;
}
