"use client";

import { useEffect, useState, type ComponentType } from "react";

export function useLazyModule<T>(
  ready: boolean,
  loader: () => Promise<T>,
): T | null {
  const [mod, setMod] = useState<T | null>(null);
  useEffect(() => {
    if (!ready || mod) return;
    let cancelled = false;
    void loader().then((next) => {
      if (!cancelled) setMod(next);
    });
    return () => {
      cancelled = true;
    };
  }, [ready, mod, loader]);
  return mod;
}

export function pick<T, K extends keyof T>(mod: T | null, key: K): T[K] | null {
  return mod ? mod[key] : null;
}

export type AnyComp = ComponentType<Record<string, unknown>>;
