"use client";

import {
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";

import { useGlassAttr } from "@/lib/use-glass-attr";

export function GlassSeam<P extends object>({
  load,
  Current,
  props,
}: {
  load: () => Promise<ComponentType<P>>;
  Current: ComponentType<P>;
  props: P;
}): ReactNode {
  const glass = useGlassAttr();
  const [Impl, setImpl] = useState<ComponentType<P> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void load().then((comp) => {
      if (!cancelled) setImpl(() => comp);
    });
    return () => {
      cancelled = true;
    };
  }, [glass, load]);

  if (glass && Impl) {
    const Glass = Impl;
    return <Glass {...props} />;
  }
  return <Current {...props} />;
}
