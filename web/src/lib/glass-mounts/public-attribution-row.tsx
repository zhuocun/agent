"use client";

import type { ComponentProps } from "react";

import { PublicAttributionRow } from "@/components/share/public-attribution-row";
import { GlassSeam } from "@/lib/glass-seam";

export function PublicAttributionRowMount(
  props: ComponentProps<typeof PublicAttributionRow>,
) {
  return (
    <GlassSeam
      surface="public-attribution-row"
      Current={PublicAttributionRow}
      props={props}
    />
  );
}
