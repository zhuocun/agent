"use client";

import { SlashCommandsPopover } from "@/components/chat/slash-commands-popover";
import type { ComponentProps } from "react";

export function SlashCommandsPopoverGlass(props: ComponentProps<typeof SlashCommandsPopover>) {
  return (
    <>
      <span hidden data-glass-mount="slash-commands-popover-glass" />
      <SlashCommandsPopover {...props} />
    </>
  );
}
