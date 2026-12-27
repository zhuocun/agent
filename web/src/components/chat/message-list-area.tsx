"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";

import { MessageList } from "@/components/chat/message-list";
import type { QuestionScrollPolicy } from "@/components/chat/use-question-scroll-policy";
import { useGlassAttr } from "@/lib/use-glass-attr";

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
  scrollPolicy?: QuestionScrollPolicy;
  pinnedQuestionId?: string | null;
};

function readMessagesScroller(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[aria-label="Messages"]');
}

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
  const glass = useGlassAttr();
  const [Glass, setGlass] =
    useState<ComponentType<MessageListGlassProps> | null>(null);
  const holdScrollRef = useRef<number | null>(null);
  const scrollerNodeRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/message-list-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.MessageListGlass);
      })
      .catch(() => {
        // Keep the current message list when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  useLayoutEffect(() => {
    const held = holdScrollRef.current;
    const previous = scrollerNodeRef.current;
    const scroller = readMessagesScroller();
    if (
      held != null &&
      pinnedQuestionId == null &&
      scroller &&
      previous &&
      scroller !== previous
    ) {
      scroller.scrollTop = held;
      window.requestAnimationFrame(() => {
        const next = readMessagesScroller();
        if (next && pinnedQuestionId == null) next.scrollTop = held;
      });
    }
    if (!scroller) return;
    scrollerNodeRef.current = scroller;
    holdScrollRef.current = scroller.scrollTop;
    const onScroll = () => {
      holdScrollRef.current = scroller.scrollTop;
    };
    scroller.addEventListener("scroll", onScroll);
    return () => {
      const latest = readMessagesScroller();
      if (latest) holdScrollRef.current = latest.scrollTop;
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [Glass, pinnedQuestionId]);

  if (glass && Glass) {
    const View = Glass;
    return (
      <View
        isTemporary={isTemporary}
        statusBannerActive={statusBannerActive}
        offline={offline}
        usageLimit={usageLimit}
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
