"use client";

import { useEffect } from "react";

import { ChunkRecoveryBanner } from "@/components/chat/chunk-recovery-banner";
import { preloadWhenIdle, requestOverlays } from "@/lib/lazy-overlay";

// Start overlay downloads as soon as this client module runs, before
// hydration finishes, so the first menu, palette or Settings open is less
// likely to wait on the network. Streamdown still waits for idle or send.
if (typeof window !== "undefined") {
  requestOverlays();
}

// Starts overlay preloads after first paint, then Streamdown once those
// chunks finish or a message needs it. Pointer, key, and focus also start
// the overlay load so a click that lands before idle still works.
export function OverlayBoot() {
  useEffect(() => preloadWhenIdle(), []);
  return <ChunkRecoveryBanner />;
}
