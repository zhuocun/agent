"use client";

import type { ComponentProps } from "react";

import { CompareView as LazyCompareView } from "@/components/chat/lazy-chat-surfaces";
import { GlassSeam } from "@/lib/glass-seam";

export function CompareViewMount(props: ComponentProps<typeof LazyCompareView>) {
  return (
    <GlassSeam surface="compare-view" Current={LazyCompareView} props={props} />
  );
}
