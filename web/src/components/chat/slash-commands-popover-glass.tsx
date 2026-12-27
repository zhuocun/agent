"use client";

import type { ComponentProps, ComponentType } from "react";

import type { SlashCommandsPopover } from "@/components/chat/slash-commands-popover";

export function SlashCommandsPopoverGlass({
  current: Current,
  ...props
}: ComponentProps<typeof SlashCommandsPopover> & {
  current: ComponentType<ComponentProps<typeof SlashCommandsPopover>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="slash-commands-popover-glass" />
      <Current {...props} />
    </>
  );
}
