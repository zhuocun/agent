"use client";

import { useEffect } from "react";

import { PlatformStatusView } from "@/components/status/platform-status-view";

export function PlatformStatusViewGlass() {
  useEffect(() => {
    void import("@/styles/glass-full-pages.css");
  }, []);
  return (
    <>
      <span hidden data-glass-mount="platform-status-view-glass" />
      <PlatformStatusView />
    </>
  );
}
