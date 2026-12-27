"use client";

import { MemoryBody } from "@/components/chat/memory-dialog";
import type { ComponentProps } from "react";

export function MemoryBodyGlass(props: ComponentProps<typeof MemoryBody>) {
  return (
    <>
      <span hidden data-glass-mount="memory-dialog-glass" />
      <MemoryBody {...props} />
    </>
  );
}
