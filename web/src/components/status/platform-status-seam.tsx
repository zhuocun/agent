"use client";

import { PlatformStatusView } from "@/components/status/platform-status-view";
import type { StatusResult } from "@/components/status/platform-status-view-glass";
import { fetchPlatformStatus } from "@/lib/apiClient";
import type { PlatformStatus } from "@/lib/types";
import { useGlassSwap, type GlassSwapSource } from "@/lib/use-glass-swap";

const STATUS_SWAP: GlassSwapSource<
  PlatformStatus,
  StatusResult,
  { initialResult?: StatusResult }
> = {
  read: () => fetchPlatformStatus(),
  settle: (request) =>
    request.then(
      (status): StatusResult => ({ kind: "ready", status }),
      (): StatusResult => ({ kind: "error" }),
    ),
  load: () =>
    import("@/components/status/platform-status-view-glass").then(
      (mod) => mod.PlatformStatusViewGlass,
    ),
};

export function PlatformStatusSeam() {
  // One status page, so there is nothing to key the read on.
  const swap = useGlassSwap(STATUS_SWAP, "status");

  if (swap.View) {
    return <swap.View initialResult={swap.result} />;
  }
  return (
    <PlatformStatusView
      initialRequest={swap.initialRequest}
      waiting={swap.waiting}
    />
  );
}
