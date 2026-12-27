"use client";

import type { ComponentProps } from "react";

import { MemoryBody } from "@/components/chat/memory-dialog";
import { GlassSeam } from "@/lib/glass-seam";

export function MemoryBodyMount(props: ComponentProps<typeof MemoryBody>) {
  return <GlassSeam surface="memory-dialog" Current={MemoryBody} props={props} />;
}
