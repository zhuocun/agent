"use client";

import type { ReactNode } from "react";

export function Phone({ children }: { children: ReactNode }) {
  return (
    <div id="stage">
      <div id="phone">
        {children}
        <div id="portal" />
      </div>
    </div>
  );
}

export function portalEl() {
  return typeof document === "undefined" ? null : document.getElementById("portal");
}
