"use client";

import { ToolPartView } from "@/components/chat/tool-part";
import type { ComponentProps } from "react";

export function ToolPartViewGlass(props: ComponentProps<typeof ToolPartView>) {
  return <ToolPartView {...props} />;
}
