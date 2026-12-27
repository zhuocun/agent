"use client";

import { ThemeToggle } from "@/components/chat/theme-toggle";

export function ThemeToggleGlass() {
  return (
    <>
      <span hidden data-glass-mount="theme-toggle-glass" />
      <ThemeToggle />
    </>
  );
}
