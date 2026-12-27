"use client";

import { AssistantMessage } from "@/components/chat/assistant-message";
import type { ComponentProps } from "react";

export function AssistantMessageGlass(props: ComponentProps<typeof AssistantMessage>) {
  return <AssistantMessage {...props} />;
}
