"use client";

import { UngroundedMarker } from "@/components/chat/ungrounded-marker";
import { GlassSeam } from "@/lib/glass-seam";

export function UngroundedMarkerMount() {
  return (
    <GlassSeam
      surface="ungrounded-marker"
      Current={UngroundedMarker}
      props={{}}
    />
  );
}
