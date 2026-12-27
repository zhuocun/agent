"use client";

import { TypingIndicator } from "@/components/chat/typing-indicator";
import { GlassSeam } from "@/lib/glass-seam";

export function TypingIndicatorMount() {
  return (
    <GlassSeam surface="typing-indicator" Current={TypingIndicator} props={{}} />
  );
}
