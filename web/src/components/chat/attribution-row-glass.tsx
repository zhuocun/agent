"use client";

import type { ComponentProps, ComponentType } from "react";

import type { AttributionRow } from "@/components/chat/attribution-row";

export function AttributionRowGlass({
  current: Current,
  ...props
}: ComponentProps<typeof AttributionRow> & {
  current: ComponentType<ComponentProps<typeof AttributionRow>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="attribution-row-glass" />
      <Current {...props} />
    </>
  );
}
