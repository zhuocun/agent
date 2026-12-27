"use client";

import type { ComponentProps } from "react";

import { SlashCommandsPopover } from "@/components/chat/slash-commands-popover";
import { GlassSeam } from "@/lib/glass-seam";

export function SlashCommandsPopoverMount(
  props: ComponentProps<typeof SlashCommandsPopover>,
) {
  return (
    <GlassSeam
      surface="slash-commands-popover"
      Current={SlashCommandsPopover}
      props={props}
    />
  );
}
