"use client";

import { UsageMeter } from "@/components/chat/usage-meter";
import type { ComponentProps } from "react";

export function UsageMeterGlass(props: ComponentProps<typeof UsageMeter>) {
  return <UsageMeter {...props} />;
}
