"use client";

import type { ComponentProps, ComponentType, ReactNode } from "react";

import { AssistantMessage } from "@/components/chat/assistant-message";
import { useGlassArea } from "@/lib/glass-published-areas";

// Set for a Compare column: nothing is saved, so the answer offers Copy alone.
export interface CompareAnswerExtras {
  // Under the answer for a turn that has no served model, such as a stopped one.
  modelName: string;
  // Sits between the answer and its model line.
  notes: ReactNode;
  // Said after the note on a switched answer.
  also?: string;
  // The id of the error box's Try Again, which reruns this column only.
  retryTestId: string;
}

export type AnswerAreaProps = ComponentProps<typeof AssistantMessage> & {
  requireSearchRanForUngrounded?: boolean;
  compare?: CompareAnswerExtras;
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
