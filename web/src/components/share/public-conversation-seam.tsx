"use client";

import { PublicConversationView } from "@/components/share/public-conversation-view";
import { GlassSeam } from "@/lib/glass-seam";

export function PublicConversationSeam({ token }: { token: string }) {
  return (
    <GlassSeam
      surface="public-conversation-view"
      Current={PublicConversationView}
      props={{ token }}
    />
  );
}
