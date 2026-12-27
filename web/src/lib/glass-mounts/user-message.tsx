"use client";

import type { ComponentProps } from "react";

import { UserMessage } from "@/components/chat/user-message";
import { GlassSeam } from "@/lib/glass-seam";

export function UserMessageMount(props: ComponentProps<typeof UserMessage>) {
  return <GlassSeam surface="user-message" Current={UserMessage} props={props} />;
}
