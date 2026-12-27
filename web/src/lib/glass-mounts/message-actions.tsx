"use client";

import type { ComponentProps } from "react";

import { MessageActions } from "@/components/chat/message-actions";
import { GlassSeam } from "@/lib/glass-seam";

export function MessageActionsMount(
  props: ComponentProps<typeof MessageActions>,
) {
  return (
    <GlassSeam surface="message-actions" Current={MessageActions} props={props} />
  );
}
