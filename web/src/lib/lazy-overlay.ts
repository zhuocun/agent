"use client";

import { useEffect, useState } from "react";

type Loader<T> = () => Promise<T>;

export type LoadFailureKind = "gone" | "transient";

type ChunkResolver = {
  resolved: boolean;
  loadingStarted: boolean;
  promise: Promise<unknown>;
};

const cache = new Map<Loader<unknown>, unknown>();
const pending = new Map<Loader<unknown>, Promise<unknown>>();
const failures = new Map<Loader<unknown>, LoadFailureKind>();
const listeners = new Set<() => void>();
const failedScripts = new Set<string>();
const loadEpoch = new Map<Loader<unknown>, number>();

const LOAD_TIMEOUT_MS = 20_000;
const CLASSIFY_TIMEOUT_MS = 3_000;

let overlaysRequested = false;
let markdownRequested = false;
let scriptWatchInstalled = false;

declare global {
  interface Window {
    __oluneChunkMaps?: Map<unknown, unknown>[];
    __oluneOrigMap?: MapConstructor;
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

function epochOf(loader: Loader<unknown>): number {
  return loadEpoch.get(loader) ?? 0;
}

function bumpEpoch(loader: Loader<unknown>): void {
  loadEpoch.set(loader, epochOf(loader) + 1);
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(label));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function restoreNativeMap(): void {
  if (typeof window === "undefined") return;
  if (window.__oluneOrigMap) window.Map = window.__oluneOrigMap;
}

function isChunkCacheMap(map: Map<unknown, unknown>): boolean {
  for (const [key, value] of map.entries()) {
    if (isResolver(value)) return true;
    if (
      isAvailabilityKey(key) &&
      value !== null &&
      typeof value === "object" &&
      "then" in value &&
      typeof (value as Promise<unknown>).then === "function"
    ) {
      return true;
    }
  }
  return false;
}

function pruneChunkMaps(force = false): boolean {
  if (typeof window === "undefined") return true;
  const maps = window.__oluneChunkMaps;
  if (!maps) return true;
  const caches = maps.filter(isChunkCacheMap);
  // Empty runtime Maps are not caches yet. Keep every capture until the
  // Turbopack Maps have entries, then drop the rest so they can be collected.
  if (caches.length === 0 && !force) return false;
  window.__oluneChunkMaps = caches;
  return true;
}

function scheduleChunkMapPrune(attempt = 0): void {
  if (pruneChunkMaps(attempt >= 40)) return;
  window.setTimeout(() => {
    scheduleChunkMapPrune(attempt + 1);
  }, 50);
}

function installScriptWatch(): void {
  if (scriptWatchInstalled || typeof window === "undefined") return;
  scriptWatchInstalled = true;
  window.addEventListener(
    "error",
    (event) => {
      const target = event.target;
      if (target instanceof HTMLScriptElement && target.src) {
        failedScripts.add(target.src);
      }
    },
    true,
  );
  window.addEventListener(
    "load",
    (event) => {
      const target = event.target;
      if (target instanceof HTMLScriptElement && target.src) {
        failedScripts.delete(target.src);
      }
    },
    true,
  );
}

restoreNativeMap();
installScriptWatch();

function isResolver(value: unknown): value is ChunkResolver {
  return (
    typeof value === "object" &&
    value !== null &&
    "loadingStarted" in value &&
    "promise" in value &&
    "resolved" in value
  );
}

function isAvailabilityKey(key: unknown): boolean {
  if (typeof key === "number") return true;
  if (typeof key !== "string") return false;
  return (
    key.includes("static/chunks") ||
    key.startsWith("[project]") ||
    key.includes("/_next/")
  );
}

if (typeof window !== "undefined") scheduleChunkMapPrune();

function isRejected(value: Promise<unknown>): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    void value.then(
      () => {
        if (done) return;
        done = true;
        resolve(false);
      },
      () => {
        if (done) return;
        done = true;
        resolve(true);
      },
    );
    queueMicrotask(() => {
      if (done) return;
      done = true;
      resolve(false);
    });
  });
}

async function resetFailedChunkLoads(): Promise<void> {
  if (typeof window === "undefined") return;
  pruneChunkMaps();
  const maps = window.__oluneChunkMaps ?? [];
  for (const map of maps) {
    for (const [key, value] of [...map.entries()]) {
      if (isResolver(value) && !value.resolved) {
        map.delete(key);
        continue;
      }
      if (
        isAvailabilityKey(key) &&
        value !== null &&
        typeof value === "object" &&
        "then" in value &&
        typeof (value as Promise<unknown>).then === "function"
      ) {
        if (await isRejected(value as Promise<unknown>)) map.delete(key);
      }
    }
  }
  for (const script of [...document.scripts]) {
    if (!script.src) continue;
    if (failedScripts.has(script.src)) script.remove();
  }
  failedScripts.clear();
}

let resetInflight: Promise<void> | null = null;

function resetFailedChunkLoadsOnce(): Promise<void> {
  if (!resetInflight) {
    resetInflight = resetFailedChunkLoads().finally(() => {
      resetInflight = null;
    });
  }
  return resetInflight;
}

function chunkUrlsFromError(error: unknown): string[] {
  const message = error instanceof Error ? error.message : String(error);
  const urls: string[] = [];
  const match = message.match(/Failed to load chunk (\S+)/);
  if (match?.[1] && typeof window !== "undefined") {
    urls.push(new URL(match[1], window.location.origin).href);
  }
  return urls;
}

function statusFromPerformance(url: string): number | null {
  if (typeof performance === "undefined") return null;
  const entries = performance.getEntriesByName(url);
  for (const entry of entries) {
    const status = (entry as PerformanceResourceTiming).responseStatus;
    if (typeof status === "number" && status > 0) return status;
  }
  return null;
}

async function classifyFailure(error: unknown): Promise<LoadFailureKind> {
  const urls = new Set([...failedScripts, ...chunkUrlsFromError(error)]);
  for (const url of urls) {
    const timed = statusFromPerformance(url);
    if (timed === 404 || timed === 410) return "gone";
    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(CLASSIFY_TIMEOUT_MS),
      });
      if (response.status === 404 || response.status === 410) return "gone";
    } catch {
      // A dropped connection is transient. Keep checking the other URLs.
    }
  }
  return "transient";
}

async function loadOnce<T>(loader: Loader<T>): Promise<T> {
  return withTimeout(loader(), LOAD_TIMEOUT_MS, "chunk load timed out");
}

export function subscribeLazyModules(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function peekAnyLoadFailure(): LoadFailureKind | null {
  let sawTransient = false;
  for (const kind of failures.values()) {
    if (kind === "gone") return "gone";
    sawTransient = true;
  }
  return sawTransient ? "transient" : null;
}

export function peekLoaderFailure<T>(
  loader: Loader<T>,
): LoadFailureKind | null {
  return failures.get(loader as Loader<unknown>) ?? null;
}

export function loadModule<T>(loader: Loader<T>): Promise<T> {
  const key = loader as Loader<unknown>;
  const cached = cache.get(key);
  if (cached) return Promise.resolve(cached as T);
  const inflight = pending.get(key);
  if (inflight) return inflight as Promise<T>;
  const started = epochOf(key);
  let promise: Promise<T>;
  promise = (async () => {
    const stale = () => epochOf(key) !== started;
    const dropPending = () => {
      if (pending.get(key) === promise) pending.delete(key);
    };
    try {
      const mod = await loadOnce(loader);
      if (stale()) return mod;
      cache.set(key, mod);
      failures.delete(key);
      dropPending();
      notify();
      return mod;
    } catch (firstError: unknown) {
      if (stale()) throw firstError;
      const kind = await classifyFailure(firstError);
      if (stale()) throw firstError;
      if (kind === "transient") {
        await resetFailedChunkLoadsOnce();
        if (stale()) throw firstError;
        try {
          const mod = await loadOnce(loader);
          if (stale()) return mod;
          cache.set(key, mod);
          failures.delete(key);
          dropPending();
          notify();
          return mod;
        } catch (retryError: unknown) {
          if (stale()) throw retryError;
          dropPending();
          failures.set(key, await classifyFailure(retryError));
          notify();
          throw retryError;
        }
      }
      dropPending();
      failures.set(key, "gone");
      notify();
      throw firstError;
    }
  })();
  pending.set(key, promise);
  return promise;
}

function requestedLoaders(): Loader<unknown>[] {
  const loaders: Loader<unknown>[] = [];
  if (overlaysRequested) {
    loaders.push(
      loadCommandPalette as Loader<unknown>,
      loadMenuImpl as Loader<unknown>,
      loadDialogImpl as Loader<unknown>,
      loadSettingsDialog as Loader<unknown>,
      loadPopoverImpl as Loader<unknown>,
      loadDrawerImpl as Loader<unknown>,
      loadCompareView as Loader<unknown>,
    );
  }
  if (markdownRequested) {
    loaders.push(loadMarkdownRenderer as Loader<unknown>);
  }
  return loaders;
}

export async function retryFailedLoads(): Promise<void> {
  const loaders = new Set<Loader<unknown>>([
    ...failures.keys(),
    ...requestedLoaders().filter((loader) => !cache.has(loader)),
  ]);
  for (const loader of loaders) {
    bumpEpoch(loader);
    pending.delete(loader);
  }
  failures.clear();
  notify();
  await resetFailedChunkLoadsOnce();
  await Promise.all(
    [...loaders].map((loader) =>
      loadModule(loader).catch(() => {
        // The banner reads the failure map after this retry finishes.
      }),
    ),
  );
}

export function reloadForMissingChunks(): void {
  window.location.reload();
}

export function peekModule<T>(loader: Loader<T>): T | null {
  return (cache.get(loader as Loader<unknown>) as T | undefined) ?? null;
}

export const loadDialogImpl = () => import("@/components/ui/dialog-impl");
export const loadDrawerImpl = () => import("@/components/ui/drawer-impl");
export const loadMenuImpl = () => import("@/components/ui/dropdown-menu-impl");
export const loadPopoverImpl = () => import("@/components/ui/popover-impl");
export const loadSettingsDialog = () =>
  import("@/components/chat/settings-dialog");
export const loadCommandPalette = () =>
  import("@/components/chat/command-palette");
export const loadCompareView = () => import("@/components/chat/compare-view");
export const loadMarkdownRenderer = () =>
  import("@/components/chat/markdown-renderer");

function startLoad<T>(loader: Loader<T>): void {
  void loadModule(loader).catch(() => {
    // The recovery banner offers Retry or Reload after the shared loader fails.
  });
}

export function requestOverlays(): void {
  const firstRequest = !overlaysRequested;
  overlaysRequested = true;
  // Palette and menus are the first surfaces a person opens. Start those
  // downloads before the heavier Settings and compare chunks.
  startLoad(loadCommandPalette);
  startLoad(loadMenuImpl);
  startLoad(loadDialogImpl);
  startLoad(loadSettingsDialog);
  startLoad(loadPopoverImpl);
  startLoad(loadDrawerImpl);
  startLoad(loadCompareView);
  if (firstRequest) notify();
}

export function overlaysAreRequested(): boolean {
  return overlaysRequested;
}

export function requestMarkdownRenderer(): void {
  markdownRequested = true;
  startLoad(loadMarkdownRenderer);
  notify();
}

export function markdownIsRequested(): boolean {
  return markdownRequested;
}

export function useLazyModule<T>(
  loader: Loader<T>,
  needed: boolean,
): T | null {
  const [mod, setMod] = useState<T | null>(() => peekModule(loader));
  const [, setEpoch] = useState(0);

  useEffect(() => {
    if (mod) return;
    if (!needed && !peekModule(loader)) return;
    let cancelled = false;
    void loadModule(loader)
      .then((next) => {
        if (!cancelled) setMod(next);
      })
      .catch(() => {
        if (!cancelled) setEpoch((n) => n + 1);
      });
    return () => {
      cancelled = true;
    };
  }, [loader, mod, needed]);

  useEffect(() => {
    return subscribeLazyModules(() => {
      const next = peekModule(loader);
      if (next) setMod(next);
      else setEpoch((n) => n + 1);
    });
  }, [loader]);

  return mod ?? peekModule(loader);
}

function scheduleIdle(go: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(go, { timeout: 1500 });
    return () => cancelIdleCallback(id);
  }
  const id = window.setTimeout(go, 1);
  return () => window.clearTimeout(id);
}

export function preloadWhenIdle(): () => void {
  // Overlay chunks first: Settings, the palette and menus are the first
  // surfaces a person opens. Streamdown waits until those loads finish so a
  // first palette open is not stuck behind the markdown renderer.
  requestOverlays();
  const cancelIdle = scheduleIdle(() => {
    void Promise.all([
      loadModule(loadDialogImpl),
      loadModule(loadDrawerImpl),
      loadModule(loadMenuImpl),
      loadModule(loadPopoverImpl),
      loadModule(loadSettingsDialog),
      loadModule(loadCommandPalette),
      loadModule(loadCompareView),
    ])
      .catch(() => {
        // Overlay preload can fail if the page is leaving. Markdown still loads.
      })
      .finally(() => {
        requestMarkdownRenderer();
      });
  });
  const onIntent = () => {
    requestOverlays();
  };
  const onComposerIntent = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest('[data-testid="composer-textarea"]')) return;
    // Typing or focusing the composer is the last quiet moment before send.
    // Load Streamdown then so the first answer does not wait on the renderer.
    requestMarkdownRenderer();
  };
  window.addEventListener("pointerdown", onIntent, { capture: true });
  window.addEventListener("keydown", onIntent, { capture: true });
  window.addEventListener("focusin", onIntent, { capture: true });
  window.addEventListener("focusin", onComposerIntent, { capture: true });
  window.addEventListener("input", onComposerIntent, { capture: true });
  return () => {
    cancelIdle();
    window.removeEventListener("pointerdown", onIntent, { capture: true });
    window.removeEventListener("keydown", onIntent, { capture: true });
    window.removeEventListener("focusin", onIntent, { capture: true });
    window.removeEventListener("focusin", onComposerIntent, { capture: true });
    window.removeEventListener("input", onComposerIntent, { capture: true });
  };
}
