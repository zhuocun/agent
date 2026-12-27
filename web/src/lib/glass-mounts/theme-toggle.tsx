"use client";

import { ThemeToggle } from "@/components/chat/theme-toggle";
import { GlassSeam } from "@/lib/glass-seam";

export function ThemeToggleMount() {
  return <GlassSeam surface="theme-toggle" Current={ThemeToggle} props={{}} />;
}
