"use client";

import { TypingIndicator } from "@/components/chat/typing-indicator";

export function TypingIndicatorGlass() {
  return (
    <>
      <span hidden data-glass-mount="typing-indicator-glass" />
      <TypingIndicator />
    </>
  );
}
