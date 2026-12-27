"use client";

import type { ComponentType, JSX } from "react";

import { ActivityGlass } from "@/components/glass/activity-glass";

export function TypingIndicatorGlass({
  current: Current,
}: {
  current?: ComponentType;
}): JSX.Element {
  void Current;
  return (
    <>
      <span hidden data-glass-mount="typing-indicator-glass" />
      <div aria-hidden="true" data-testid="typing-indicator">
        <ActivityGlass label="Thinking…" hidden />
      </div>
    </>
  );
}
