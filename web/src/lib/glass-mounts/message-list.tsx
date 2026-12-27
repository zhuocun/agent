"use client";

import type { ComponentProps } from "react";

import { MessageList } from "@/components/chat/message-list";
import type { QuestionScrollPolicy } from "@/components/chat/use-question-scroll-policy";
import { GlassSeam } from "@/lib/glass-seam";

export function MessageListMount(
  props: ComponentProps<typeof MessageList> & {
    scrollPolicy?: QuestionScrollPolicy;
    pinnedQuestionId?: string | null;
  },
) {
  return (
    <GlassSeam
      surface="message-list"
      Current={MessageList as typeof MessageListMount}
      props={props}
    />
  );
}
