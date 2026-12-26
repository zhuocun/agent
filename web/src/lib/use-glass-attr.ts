"use client";

import { useSyncExternalStore } from "react";

const GLASS_ATTR = "data-glass";
const GLASS_FLAG_EVENT = "olune-glass-flag";

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(GLASS_FLAG_EVENT, onStoreChange);
  return () => {
    window.removeEventListener(GLASS_FLAG_EVENT, onStoreChange);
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

/** Reads `data-glass` on `<html>` without pulling the flag store into first load. */
export function useGlassAttr(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
