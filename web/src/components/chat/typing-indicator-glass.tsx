"use client";

import type { ComponentType } from "react";

export function TypingIndicatorGlass({
  current: Current,
}: {
  current?: ComponentType;
}) {
  return (
    <>
      <span hidden data-glass-mount="typing-indicator-glass" />
      {Current ? <Current /> : null}
    </>
  );
}
