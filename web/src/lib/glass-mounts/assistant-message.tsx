"use client";

import type { ComponentProps } from "react";

import { AssistantMessage } from "@/components/chat/assistant-message";
import { GlassSeam } from "@/lib/glass-seam";

export function AssistantMessageMount(
  props: ComponentProps<typeof AssistantMessage>,
) {
  return (
    <GlassSeam
      surface="assistant-message"
      Current={AssistantMessage}
      props={props}
    />
  );
}
