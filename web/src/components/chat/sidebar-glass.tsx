"use client";

import { Sidebar } from "@/components/chat/sidebar";
import type { ComponentProps } from "react";

export function SidebarGlass(props: ComponentProps<typeof Sidebar>) {
  return <Sidebar {...props} />;
}
