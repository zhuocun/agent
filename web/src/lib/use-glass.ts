"use client";

import { useSyncExternalStore } from "react";

import { GLASS_ATTR, subscribeGlassFlag } from "@/lib/glass-flag";

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const stopFlag = subscribeGlassFlag(onStoreChange);
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("popstate", onStoreChange);
  return () => {
    stopFlag();
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("popstate", onStoreChange);
  };
}

function getSnapshot(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.hasAttribute(GLASS_ATTR)
  );
}

function getServerSnapshot(): boolean {
  return false;
}

/** Same answer as `data-glass` on `<html>`. Flag off is the default. */
export function useGlass(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
