"use client";

import { ToolPartView } from "@/components/chat/tool-part";
import type { ComponentProps } from "react";

export function ToolPartViewGlass(props: ComponentProps<typeof ToolPartView>) {
  return (
    <>
      <span hidden data-glass-mount="tool-part-glass" />
      <ToolPartView {...props} />
    </>
  );
}
