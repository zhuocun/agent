"use client";

import { UserMessage } from "@/components/chat/user-message";
import type { ComponentProps } from "react";

export function UserMessageGlass(props: ComponentProps<typeof UserMessage>) {
  return <UserMessage {...props} />;
}
