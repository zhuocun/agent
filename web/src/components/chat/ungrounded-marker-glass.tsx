"use client";

import type { ComponentType } from "react";

export function UngroundedMarkerGlass({
  current: Current,
}: {
  current: ComponentType;
}) {
  return (
    <>
      <span hidden data-glass-mount="ungrounded-marker-glass" />
      <Current />
    </>
  );
}
