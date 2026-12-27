"use client";

import type { ComponentProps } from "react";

import { UsageMeter } from "@/components/chat/usage-meter";
import { GlassSeam } from "@/lib/glass-seam";

export function UsageMeterMount(props: ComponentProps<typeof UsageMeter>) {
  return <GlassSeam surface="usage-meter" Current={UsageMeter} props={props} />;
}
