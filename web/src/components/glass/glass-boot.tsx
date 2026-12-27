"use client";

import { useEffect } from "react";

import { syncGlassFlagFromLocation } from "@/lib/glass-flag";

// Tiny first-load hook. Look, type and glass CSS load only when the flag is on.
export function GlassBoot() {
  useEffect(() => {
    const on = syncGlassFlagFromLocation();
    if (!on) return;
    if (!document.querySelector("link[data-glass-css]")) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/glass.css";
      link.setAttribute("data-glass-css", "");
      document.head.appendChild(link);
    }
    let stop: (() => void) | undefined;
    let observer: MutationObserver | undefined;
    void import("@/lib/glass-look").then((mod) => {
      stop = mod.watchGlassLook();
      let dark = document.documentElement.classList.contains("dark");
      observer = new MutationObserver(() => {
        const next = document.documentElement.classList.contains("dark");
        if (next === dark) return;
        dark = next;
        mod.applyGlassLook();
      });
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
    });
    return () => {
      stop?.();
      observer?.disconnect();
    };
  }, []);

  return null;
}
