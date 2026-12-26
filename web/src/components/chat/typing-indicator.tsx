"use client";

import { cn } from "@/lib/utils";

export function TypingIndicator() {
  return (
    <div
      aria-hidden="true"
      data-testid="typing-indicator"
      className="inline-flex w-fit items-center gap-1.5"
    >
      <span
        className={cn(
          "size-1.5 rounded-full bg-foreground/30",
          "motion-safe:animate-pulse-soft",
        )}
      />
      <span className="ui-caption font-medium text-muted-foreground">
        Thinking…
      </span>
    </div>
  );
}
