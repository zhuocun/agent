"use client";

import { useEffect, useState, type ComponentProps, type ComponentType } from "react";

import { AssistantMessage } from "@/components/chat/assistant-message";
import { useGlassAttr } from "@/lib/use-glass-attr";

export type AnswerAreaProps = ComponentProps<typeof AssistantMessage>;

export function AnswerArea(props: AnswerAreaProps) {
  const glass = useGlassAttr();
  const [Glass, setGlass] = useState<ComponentType<AnswerAreaProps> | null>(
    null,
  );

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/assistant-message-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.AssistantMessageGlass);
      })
      .catch(() => {
        // Keep the current answer when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass) {
    const View = Glass;
    return <View {...props} />;
  }
  return <AssistantMessage {...props} />;
}
