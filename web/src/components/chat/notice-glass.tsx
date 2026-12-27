"use client";

import { useEffect, useState, type CSSProperties, type JSX, type ReactNode } from "react";

import { Glass } from "@/components/glass/glass";
import { prefersReducedMotion } from "@/lib/motion";
import { Spring, SPRING } from "@/lib/use-spring";
import { useLayout } from "@/lib/use-layout";

export function NoticeGlass({
  width,
  className,
  children,
}: {
  width?: number;
  className?: string;
  children: ReactNode;
}): JSX.Element {
  const layout = useLayout();
  const [progress, setProgress] = useState(prefersReducedMotion() ? 1 : 0);
  const travel = layout.mode === "phone" ? 10 : 12;

  useEffect(() => {
    const spring = new Spring(
      prefersReducedMotion() ? 1 : 0,
      setProgress,
      SPRING.notice,
    );
    spring.to(1);
    return () => spring.set(spring.v);
  }, []);

  const style: CSSProperties = {
    width,
    opacity: Math.min(1, Math.max(0, progress)),
    transform: `translateY(${-travel * (1 - progress)}px)`,
  };

  return (
    <Glass
      level="control"
      radius={layout.mode === "phone" ? 23 : 22}
      className={className ?? "g-notice"}
      style={style}
    >
      {children}
    </Glass>
  );
}
