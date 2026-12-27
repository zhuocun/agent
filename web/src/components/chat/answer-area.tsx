"use client";

import type { ComponentProps, ComponentType } from "react";

import { AssistantMessage } from "@/components/chat/assistant-message";
import { useGlassArea } from "@/lib/glass-published-areas";

export type AnswerAreaProps = ComponentProps<typeof AssistantMessage> & {
  requireSearchRanForUngrounded?: boolean;
};

export function AnswerArea(props: AnswerAreaProps) {
  const Glass = useGlassArea("assistant-message") as ComponentType<
    AnswerAreaProps & { current: typeof AssistantMessage }
  > | null;

  if (Glass) {
    const View = Glass;
    return <View current={AssistantMessage} {...props} />;
  }
  return <AssistantMessage {...props} />;
}
