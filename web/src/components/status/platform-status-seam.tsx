"use client";

import { useEffect, useState, type ComponentType } from "react";

import { PlatformStatusView } from "@/components/status/platform-status-view";
import { useGlassAttr } from "@/lib/use-glass-attr";

export function PlatformStatusSeam() {
  const glass = useGlassAttr();
  const [Glass, setGlass] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/status/platform-status-view-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.PlatformStatusViewGlass);
      })
      .catch(() => {
        // Keep the current status page when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass) {
    return <Glass />;
  }
  return <PlatformStatusView />;
}
