"use client";

import { useEffect, useState, type CSSProperties } from "react";

export function SkeletonGlass({
  width,
  height = 12,
  label = "Loading",
  style,
}: {
  width: string | number;
  height?: number;
  label?: string;
  style?: CSSProperties;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 200);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) {
    return (
      <span className="sr-only" role="status">
        {label}
      </span>
    );
  }
  return (
    <>
      <span className="sr-only" role="status">
        {label}
      </span>
      <span
        className="sk"
        aria-hidden="true"
        data-slot="skeleton"
        style={{ width, height, ...style }}
      />
    </>
  );
}
