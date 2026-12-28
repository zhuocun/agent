"use client";

import type { ComponentProps, ComponentType } from "react";

import { UserMessage } from "@/components/chat/user-message";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";

export type UserMessageAreaProps = ComponentProps<typeof UserMessage> & {
  // A Compare question: the bubble alone, with no options.
  readOnly?: boolean;
  // No question follows this one. The glass bubble keeps its options button in
  // view, and editing it warns of nothing to replace.
  newestQuestion?: boolean;
};

type UserMessageGlassProps = UserMessageAreaProps & {
  current: ComponentType<UserMessageAreaProps>;
};

export function UserMessageArea(props: UserMessageAreaProps) {
  const Glass = (useGlassArea("user-message") as ComponentType<UserMessageGlassProps> | null);

  if (Glass) {
    const View = Glass;
    return <View current={UserMessage} {...props} />;
  }
  return <UserMessage {...props} />;
}
