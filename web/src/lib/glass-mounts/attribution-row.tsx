"use client";

import type { ComponentProps } from "react";

import { AttributionRow } from "@/components/chat/attribution-row";
import { GlassSeam } from "@/lib/glass-seam";

export function AttributionRowMount(
  props: ComponentProps<typeof AttributionRow>,
) {
  return (
    <GlassSeam surface="attribution-row" Current={AttributionRow} props={props} />
  );
}
