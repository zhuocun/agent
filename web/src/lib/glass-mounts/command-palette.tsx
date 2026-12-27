"use client";

import type { ComponentProps } from "react";

import { CommandPalette as LazyCommandPalette } from "@/components/chat/lazy-chat-surfaces";
import { GlassSeam } from "@/lib/glass-seam";

export function CommandPaletteMount(
  props: ComponentProps<typeof LazyCommandPalette>,
) {
  return (
    <GlassSeam
      surface="command-palette"
      Current={LazyCommandPalette}
      props={props}
    />
  );
}
