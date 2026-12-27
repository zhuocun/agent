"use client";

import type { ComponentProps } from "react";

import { CompareColumn } from "@/components/chat/compare-column";
import { GlassSeam } from "@/lib/glass-seam";

export function CompareColumnMount(props: ComponentProps<typeof CompareColumn>) {
  return (
    <GlassSeam surface="compare-column" Current={CompareColumn} props={props} />
  );
}
