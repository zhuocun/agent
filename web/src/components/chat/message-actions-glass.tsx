"use client";

import type { ComponentProps, ComponentType } from "react";

import type { MessageActions } from "@/components/chat/message-actions";

export function MessageActionsGlass({
  current: Current,
  ...props
}: ComponentProps<typeof MessageActions> & {
  current: ComponentType<ComponentProps<typeof MessageActions>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="message-actions-glass" />
      <Current {...props} />
    </>
  );
}
