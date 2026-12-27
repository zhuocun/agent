"use client";

import { useEffect, useState, type CSSProperties } from "react";

export function SkeletonGlass({
  width,
  height = 12,
  label = "Loading",
  announce = true,
  style,
}: {
  width: string | number;
  height?: number;
  label?: string;
  announce?: boolean;
  style?: CSSProperties;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 200);
    return () => window.clearTimeout(timer);
  }, []);
  const status = announce ? (
    <span className="sr-only" role="status" aria-label={label}>
      {label}
    </span>
  ) : null;
  if (!visible) {
    return status;
  }
  return (
    <>
      {status}
      <span
        className="sk"
        aria-hidden="true"
        data-slot="skeleton"
        style={{ width, height, ...style }}
      />
    </>
  );
}
