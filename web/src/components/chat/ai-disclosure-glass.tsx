"use client";

import type { ComponentType } from "react";

export function AiDisclosureGlass({
  current: Current,
}: {
  current: ComponentType;
}) {
  return (
    <>
      <span hidden data-glass-mount="ai-disclosure-glass" />
      <Current />
    </>
  );
}
