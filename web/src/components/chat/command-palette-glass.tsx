"use client";

import { CommandPalette } from "@/components/chat/command-palette";
import type { ComponentProps } from "react";

export function CommandPaletteGlass(props: ComponentProps<typeof CommandPalette>) {
  return (
    <>
      <span hidden data-glass-mount="command-palette-glass" />
      <CommandPalette {...props} />
    </>
  );
}
