"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { ChunkRecoveryBanner } from "@/components/chat/chunk-recovery-banner";
import { releaseAccountDraftHold } from "@/lib/preboot-hints";
import {
  loadCommandPalette,
  loadDialogImpl,
  loadDrawerImpl,
  loadMenuImpl,
  loadPopoverImpl,
  loadSettingsDialog,
  preloadWhenIdle,
} from "@/lib/lazy-overlay";
import type { PrebootAction } from "@/lib/preboot-boot";

function isPrebootAction(action: string): action is PrebootAction {
  return (
    action === "sidebar" ||
    action === "connect" ||
    action === "turn-off" ||
    action === "palette" ||
    action === "new-chat" ||
    action === "menu" ||
    action === "collapse" ||
    action === "advanced" ||
    action === "select" ||
    action === "collections"
  );
}

function loadPrebootAction(action: string): void {
  if (!isPrebootAction(action)) return;
  switch (action) {
    case "sidebar":
      void loadDrawerImpl().catch(() => {});
      void loadDialogImpl().catch(() => {});
      return;
    case "connect":
      void loadSettingsDialog().catch(() => {});
      void loadDialogImpl().catch(() => {});
      return;
    case "palette":
    case "advanced":
      void loadCommandPalette().catch(() => {});
      void loadDialogImpl().catch(() => {});
      return;
    case "menu":
      void loadMenuImpl().catch(() => {});
      return;
    case "select":
    case "collections":
      void loadPopoverImpl().catch(() => {});
      return;
    case "turn-off":
    case "new-chat":
    case "collapse":
      return;
    default: {
      const exhaustive: never = action;
      throw new Error(`Unhandled preboot action: ${exhaustive}`);
    }
  }
}

if (typeof window !== "undefined") {
  const host = window as Window & {
    __oluneLoadPrebootAction?: (action: string) => void;
    __olunePrebootActions?: unknown;
  };
  host.__oluneLoadPrebootAction = loadPrebootAction;
  const queued = host.__olunePrebootActions;
  if (Array.isArray(queued)) {
    for (const action of queued) {
      if (typeof action === "string") loadPrebootAction(action);
    }
  }
}

export function OverlayBoot() {
  const pathname = usePathname();
  useEffect(() => preloadWhenIdle(), []);
  useEffect(() => {
    // Leaving the chat unmounts the welcome hold. This boot stays mounted
    // across that route change, so it can release the hold on the next page.
    if (pathname !== "/") releaseAccountDraftHold();
  }, [pathname]);
  return <ChunkRecoveryBanner />;
}
