"use client";

import { MemoryBody } from "@/components/chat/memory-dialog";
import type { ComponentProps } from "react";

export function MemoryBodyGlass(props: ComponentProps<typeof MemoryBody>) {
  return <MemoryBody {...props} />;
}
