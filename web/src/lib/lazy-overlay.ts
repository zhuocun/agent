"use client";

import { useEffect, useState } from "react";

type Loader<T> = () => Promise<T>;

const cache = new Map<Loader<unknown>, unknown>();
const pending = new Map<Loader<unknown>, Promise<unknown>>();
const listeners = new Set<() => void>();

let overlaysRequested = false;
let markdownRequested = false;

function notify(): void {
  for (const listener of listeners) listener();
}

export function subscribeLazyModules(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadModule<T>(loader: Loader<T>): Promise<T> {
  const cached = cache.get(loader as Loader<unknown>);
  if (cached) return Promise.resolve(cached as T);
  const inflight = pending.get(loader as Loader<unknown>);
  if (inflight) return inflight as Promise<T>;
  const promise = loader()
    .then((mod) => {
      cache.set(loader as Loader<unknown>, mod);
      pending.delete(loader as Loader<unknown>);
      notify();
      return mod;
    })
    .catch((error: unknown) => {
      pending.delete(loader as Loader<unknown>);
      throw error;
    });
  pending.set(loader as Loader<unknown>, promise);
  return promise;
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
    // A navigation can abort a preload. The next open retries the import.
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
        // Keep the surface closed until a later intent retries the import.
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
