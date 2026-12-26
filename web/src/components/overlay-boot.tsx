"use client";

import { useEffect } from "react";

import { ChunkRecoveryBanner } from "@/components/chat/chunk-recovery-banner";
import { preloadWhenIdle } from "@/lib/lazy-overlay";

export function OverlayBoot() {
  useEffect(() => preloadWhenIdle(), []);
  return <ChunkRecoveryBanner />;
}
