"use client";

import { useEffect } from "react";

export default function Baseline() {
  useEffect(() => {
    (window as unknown as { __hydratedAt?: number }).__hydratedAt = performance.now();
  }, []);
  return <main>baseline</main>;
}
