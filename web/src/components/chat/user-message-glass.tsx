"use client";

import type { ComponentProps, ComponentType } from "react";

import type { UserMessage } from "@/components/chat/user-message";

export function UserMessageGlass({
  current: Current,
  ...props
}: ComponentProps<typeof UserMessage> & {
  current: ComponentType<ComponentProps<typeof UserMessage>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="user-message-glass" />
      <Current {...props} />
    </>
  );
}
