"use client";

import { useEffect, useState, type ComponentProps, type ComponentType } from "react";

import { UserMessage } from "@/components/chat/user-message";
import { useGlassAttr } from "@/lib/use-glass-attr";

export type UserMessageAreaProps = ComponentProps<typeof UserMessage>;

export function UserMessageArea(props: UserMessageAreaProps) {
  const glass = useGlassAttr();
  const [Glass, setGlass] =
    useState<ComponentType<UserMessageAreaProps> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/user-message-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.UserMessageGlass);
      })
      .catch(() => {
        // Keep the current question when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass) {
    const View = Glass;
    return <View {...props} />;
  }
  return <UserMessage {...props} />;
}
