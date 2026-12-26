"use client";

import { useSyncExternalStore } from "react";

import { isGlassEnabled } from "@/lib/glass-flag";

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("popstate", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("popstate", onStoreChange);
  };
}

function getServerSnapshot(): boolean {
  return false;
}

/** Same answer as `data-glass` on `<html>`. Flag off is the default. */
export function useGlass(): boolean {
  return useSyncExternalStore(subscribe, isGlassEnabled, getServerSnapshot);
}
