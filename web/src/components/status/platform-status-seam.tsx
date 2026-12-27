"use client";

import { PlatformStatusView } from "@/components/status/platform-status-view";
import { GlassSeam } from "@/lib/glass-seam";

export function PlatformStatusSeam() {
  return (
    <GlassSeam
      surface="platform-status-view"
      Current={PlatformStatusView}
      props={{}}
    />
  );
}
