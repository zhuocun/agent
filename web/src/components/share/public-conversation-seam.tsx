"use client";

import { useEffect, useState, type ComponentType } from "react";

import { PublicConversationView } from "@/components/share/public-conversation-view";
import { useGlassAttr } from "@/lib/use-glass-attr";

export function PublicConversationSeam({ token }: { token: string }) {
  const glass = useGlassAttr();
  const [Glass, setGlass] = useState<ComponentType<{ token: string }> | null>(
    null,
  );

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/share/public-conversation-view-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.PublicConversationViewGlass);
      })
      .catch(() => {
        // Keep the current share page when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass) {
    return <Glass token={token} />;
  }
  return <PublicConversationView token={token} />;
}
