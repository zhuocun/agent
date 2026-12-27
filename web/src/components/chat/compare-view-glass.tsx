"use client";

import { CompareView } from "@/components/chat/compare-view";
import type { ComponentProps } from "react";

export function CompareViewGlass(props: ComponentProps<typeof CompareView>) {
  return <CompareView {...props} />;
}
