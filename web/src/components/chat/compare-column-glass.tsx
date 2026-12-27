"use client";

import { CompareColumn } from "@/components/chat/compare-column";
import type { ComponentProps } from "react";

export function CompareColumnGlass(props: ComponentProps<typeof CompareColumn>) {
  return <CompareColumn {...props} />;
}
