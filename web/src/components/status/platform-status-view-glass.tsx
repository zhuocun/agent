"use client";

import { useEffect } from "react";

import { PlatformStatusView } from "@/components/status/platform-status-view";

export function PlatformStatusViewGlass() {
  useEffect(() => {
    void import("@/styles/glass-full-pages.css");
  }, []);
  return <PlatformStatusView />;
}
