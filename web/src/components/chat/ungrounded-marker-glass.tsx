"use client";

import { UngroundedMarker } from "@/components/chat/ungrounded-marker";

export function UngroundedMarkerGlass() {
  return (
    <>
      <span hidden data-glass-mount="ungrounded-marker-glass" />
      <UngroundedMarker />
    </>
  );
}
