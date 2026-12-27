"use client";

import { AttributionRow } from "@/components/chat/attribution-row";
import type { ComponentProps } from "react";

export function AttributionRowGlass(props: ComponentProps<typeof AttributionRow>) {
  return (
    <>
      <span hidden data-glass-mount="attribution-row-glass" />
      <AttributionRow {...props} />
    </>
  );
}
