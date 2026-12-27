"use client";

import { PublicConversationView } from "@/components/share/public-conversation-view";
import type { ComponentProps } from "react";

export function PublicConversationViewGlass(props: ComponentProps<typeof PublicConversationView>) {
  return <PublicConversationView {...props} />;
}
