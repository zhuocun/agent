"use client";

import { AttributionRow } from "@/components/chat/attribution-row";
import type { ComponentProps } from "react";

export function AttributionRowGlass(props: ComponentProps<typeof AttributionRow>) {
  return <AttributionRow {...props} />;
}
