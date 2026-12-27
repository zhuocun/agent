"use client";

import { MessageActions } from "@/components/chat/message-actions";
import type { ComponentProps } from "react";

export function MessageActionsGlass(props: ComponentProps<typeof MessageActions>) {
  return <MessageActions {...props} />;
}
