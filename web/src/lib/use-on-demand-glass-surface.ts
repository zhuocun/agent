"use client";

import { useEffect } from "react";

import type { GlassSurface } from "@/lib/glass-seam";
import { useGlassAttr } from "@/lib/use-glass-attr";

// Load the glass chunk and its area CSS without swapping the live Current
// instance. Use this where a remount would drop a draft, close a menu, or
// blank the welcome.
export function useOnDemandGlassSurface(surface: GlassSurface): void {
  const glass = useGlassAttr();
  useEffect(() => {
    if (!glass) return;
    void import("@/lib/glass-lazy-entry").then((mod) => {
      void mod.loadGlassSurface(surface);
    });
  }, [glass, surface]);
}
