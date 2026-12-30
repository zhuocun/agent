"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

type GlassAreaListener = () => void;

const publishedAreas = new Map<string, unknown>();
const listeners = new Set<GlassAreaListener>();
const keyListeners = new Map<string, Set<GlassAreaListener>>();
let glassAreasTick = 0;

function notifyKey(key: string): void {
  const bucket = keyListeners.get(key);
  if (!bucket) return;
  for (const listener of bucket) listener();
}

// Most areas wait for the first screen's to download. Anything beyond the empty
// home screen, an open dialog included, calls for them at once.
let needLater: () => void = () => {};
export const laterGlassAreasNeeded = new Promise<void>((resolve) => {
  needLater = resolve;
});
export function needLaterGlassAreas(): void {
  needLater();
}

export function publishGlassArea(key: string, value: unknown): void {
  publishedAreas.set(key, value);
  glassAreasTick += 1;
  for (const listener of listeners) listener();
  notifyKey(key);
}

export function readGlassArea(key: string): unknown {
  return publishedAreas.get(key) ?? null;
}

function subscribeGlassArea(
  key: string,
  listener: GlassAreaListener,
): () => void {
  let bucket = keyListeners.get(key);
  if (!bucket) {
    bucket = new Set();
    keyListeners.set(key, bucket);
  }
  bucket.add(listener);
  return () => {
    bucket?.delete(listener);
    if (bucket && bucket.size === 0) keyListeners.delete(key);
  };
}

export function clearGlassAreas(): void {
  if (typeof document !== "undefined") {
    document.documentElement.removeAttribute("data-glass-areas");
  }
  if (publishedAreas.size === 0) return;
  const keys = [...publishedAreas.keys()];
  publishedAreas.clear();
  glassAreasTick += 1;
  for (const listener of listeners) listener();
  for (const key of keys) notifyKey(key);
}

export function subscribeGlassAreas(listener: GlassAreaListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getGlassAreasTick(): number {
  return glassAreasTick;
}

function getServerGlassAreasTick(): number {
  return 0;
}

export function useGlassAreasTick(): number {
  return useSyncExternalStore(
    subscribeGlassAreas,
    getGlassAreasTick,
    getServerGlassAreasTick,
  );
}

export function useGlassArea(key: string): unknown {
  return useSyncExternalStore(
    (listener) => subscribeGlassArea(key, listener),
    () => publishedAreas.get(key) ?? null,
    () => null,
  );
}

/**
 * The glass version of a dialog, or null to show the current one. A dialog that
 * opened in the current version keeps it until it closes: a swap under the
 * person would drop their page and what they typed.
 */
export function useGlassDialog(key: string, open: boolean): unknown {
  const glass = useGlassArea(key);
  const [holdCurrent, setHoldCurrent] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);

  useEffect(() => {
    if (open) needLaterGlassAreas();
  }, [open]);

  if (open !== wasOpen) {
    setWasOpen(open);
    setHoldCurrent(open && glass === null);
  }

  return open && !holdCurrent ? glass : null;
}
