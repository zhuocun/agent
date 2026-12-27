"use client";

import { PublicAttributionRow } from "@/components/share/public-attribution-row";
import type { ComponentProps } from "react";

export function PublicAttributionRowGlass(props: ComponentProps<typeof PublicAttributionRow>) {
  return <PublicAttributionRow {...props} />;
}
