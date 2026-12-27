"use client";

import type { ComponentProps, ComponentType } from "react";

import type { CommandPalette } from "@/components/chat/command-palette";

export function CommandPaletteGlass({
  current: Current,
  ...props
}: ComponentProps<typeof CommandPalette> & {
  current: ComponentType<ComponentProps<typeof CommandPalette>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="command-palette-glass" />
      <Current {...props} />
    </>
  );
}
