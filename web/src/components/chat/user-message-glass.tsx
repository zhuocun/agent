"use client";

import { UserMessage } from "@/components/chat/user-message";
import type { ComponentProps } from "react";

export function UserMessageGlass(props: ComponentProps<typeof UserMessage>) {
  return (
    <>
      <span hidden data-glass-mount="user-message-glass" />
      <UserMessage {...props} />
    </>
  );
}
