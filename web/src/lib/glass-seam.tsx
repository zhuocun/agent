"use client";

import {
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";

import { useGlassAttr } from "@/lib/use-glass-attr";
import { whenNoPress } from "@/lib/when-no-press";

export type GlassSurface =
  | "shell"
  | "header"
  | "offline"
  | "temporary"
  | "degraded"
  | "usage"
  | "toast";

export function GlassSeam<P extends object>({
  surface,
  Current,
  props,
}: {
  surface: GlassSurface;
  Current: ComponentType<P>;
  props: P;
}): ReactNode {
  const glass = useGlassAttr();
  const [Impl, setImpl] = useState<ComponentType<P> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    let cancelSwap = () => {};
    void import("@/lib/glass-lazy-entry").then(async (mod) => {
      const comp = (await mod.loadGlassSurface(surface)) as ComponentType<P>;
      if (!cancelled) cancelSwap = whenNoPress(() => setImpl(() => comp));
    });
    return () => {
      cancelled = true;
      cancelSwap();
    };
  }, [glass, surface]);

  if (glass && Impl) {
    const Glass = Impl;
    return <Glass {...props} />;
  }
  return <Current {...props} />;
}
