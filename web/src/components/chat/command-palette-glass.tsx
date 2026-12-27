"use client";

import { CommandPalette } from "@/components/chat/command-palette";
import type { ComponentProps } from "react";

export function CommandPaletteGlass(props: ComponentProps<typeof CommandPalette>) {
  return <CommandPalette {...props} />;
}
