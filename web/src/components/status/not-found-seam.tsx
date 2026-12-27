"use client";

import { useEffect, useState, type ComponentType, type ReactNode } from "react";

import { useGlassAttr } from "@/lib/use-glass-attr";

export function NotFoundSeam({ current }: { current: ReactNode }) {
  const glass = useGlassAttr();
  const [Glass, setGlass] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/status/not-found-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.NotFoundGlass);
      })
      .catch(() => {
        // Keep the current not-found page when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass) {
    const NotFoundView = Glass;
    return <NotFoundView />;
  }
  return current;
}
