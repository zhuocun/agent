"use client";

import type { ComponentType, ReactNode } from "react";

import { MessageList } from "@/components/chat/message-list";
import type { QuestionScrollPolicy } from "@/components/chat/use-question-scroll-policy";
import { useGlassArea } from "@/lib/glass-published-areas";

export interface MessageListAreaProps {
  children: ReactNode;
  isTemporary?: boolean;
  statusBannerActive?: boolean;
  offline?: boolean;
  usageLimit?: boolean;
  followBottom?: boolean;
  scrollPolicy?: QuestionScrollPolicy;
  pinnedQuestionId?: string | null;
}

type MessageListGlassProps = {
  children: ReactNode;
  isTemporary?: boolean;
  statusBannerActive?: boolean;
  offline?: boolean;
  usageLimit?: boolean;
  followBottom?: boolean;
  scrollPolicy?: QuestionScrollPolicy;
  pinnedQuestionId?: string | null;
};

export function MessageListArea({
  children,
  isTemporary = false,
  statusBannerActive = false,
  offline = false,
  usageLimit = false,
  followBottom = true,
  scrollPolicy = "follow-bottom",
  pinnedQuestionId = null,
}: MessageListAreaProps) {
  const Glass = useGlassArea("message-list") as ComponentType<
    MessageListGlassProps & { current: typeof MessageList }
  > | null;

  if (Glass) {
    const View = Glass;
    return (
      <View
        current={MessageList}
        isTemporary={isTemporary}
        statusBannerActive={statusBannerActive}
        offline={offline}
        usageLimit={usageLimit}
        followBottom={followBottom}
        scrollPolicy={scrollPolicy}
        pinnedQuestionId={pinnedQuestionId}
      >
        {children}
      </View>
    );
  }

  return (
    <MessageList
      isTemporary={isTemporary}
      statusBannerActive={statusBannerActive}
      offline={offline}
      usageLimit={usageLimit}
      followBottom={followBottom}
    >
      {children}
    </MessageList>
  );
}
