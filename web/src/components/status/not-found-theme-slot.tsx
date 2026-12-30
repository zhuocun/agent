"use client";

import { useEffect, useState, type ComponentType } from "react";

import { useGlassAttr } from "@/lib/use-glass-attr";

// The appearance button needs the glass menu, which stays out of first load. It
// fills a slot of its own size, so nothing on screen moves or is replaced.
export function NotFoundThemeSlot() {
  const glass = useGlassAttr();
  const [Button, setButton] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (!glass) return;
    void import("@/components/share/public-page-header-glass")
      .then((mod) => setButton(() => mod.PublicThemeButtonGlass))
      .catch(() => {});
  }, [glass]);

  return <span className="nf-theme">{Button ? <Button /> : null}</span>;
}
