"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

// History integration for modal overlays (drawer, sheets, dialogs, palette).
// Each open overlay occupies one history entry so Back closes the topmost
// overlay and stays on the chat. The stack lives in `history.state` beside
// Next.js App Router fields; we never replace that object wholesale.
//
// Styling stays in the overlay components. This module owns only the history
// contract: push on open, unwind on UI close, sync on Back/Forward, and drop
// leftover overlay entries after a reload.

export const OVERLAY_HISTORY_KEY = "oluneOverlays";

type OverlayListener = (open: boolean) => void;

interface OverlayRecord {
  id: string;
  setOpen: OverlayListener;
  open: boolean;
  mounted: boolean;
}

const records = new Map<string, OverlayRecord>();
const pendingUnmount = new Map<string, number>();

let listening = false;
let booted = false;
let ignorePop = 0;
let discardingForReload = false;
const queued: Array<() => void> = [];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readStack(state: unknown = window.history.state): string[] {
  if (!isRecord(state)) return [];
  const raw = state[OVERLAY_HISTORY_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === "string");
}

function cloneState(): Record<string, unknown> {
  const state = window.history.state;
  return isRecord(state) ? { ...state } : {};
}

function writeStack(stack: string[], mode: "push" | "replace"): void {
  const next = cloneState();
  if (stack.length === 0) {
    delete next[OVERLAY_HISTORY_KEY];
  } else {
    next[OVERLAY_HISTORY_KEY] = stack;
  }
  if (mode === "push") {
    window.history.pushState(next, "");
  } else {
    window.history.replaceState(next, "");
  }
}

function enqueue(op: () => void): void {
  if (ignorePop > 0) {
    queued.push(op);
    return;
  }
  op();
}

function flushQueue(): void {
  // history.back() is asynchronous. Run one queued operation at a time and
  // stop when that operation starts another back(), leaving the rest queued
  // for the matching popstate. Draining the whole queue in one loop would
  // let a later pushState land before the pending back() and then be popped.
  while (queued.length > 0 && ignorePop === 0) {
    const op = queued.shift();
    op?.();
  }
}

function goBack(): void {
  ignorePop += 1;
  window.history.back();
}

function applyStack(stack: string[]): void {
  const wanted = new Set(stack);
  for (const record of records.values()) {
    if (!record.mounted) continue;
    const shouldOpen = wanted.has(record.id);
    if (record.open !== shouldOpen) {
      record.open = shouldOpen;
      record.setOpen(shouldOpen);
    }
  }
}

function onPopState(): void {
  // A popstate we triggered with history.back()/go() is only unwinding an
  // entry the UI already closed. Applying the destination stack here would
  // close an overlay that opened in the same turn (palette → Settings).
  if (ignorePop > 0) {
    ignorePop -= 1;
    if (ignorePop === 0) flushQueue();
    return;
  }
  applyStack(readStack());
}

function ensureListening(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("popstate", onPopState);
}

function overlayHistoryDepth(): number {
  if (typeof window === "undefined") return 0;
  // Never walk past the first entry in this tab: a stale stack must not
  // send Back off the origin.
  return Math.min(readStack().length, Math.max(window.history.length - 1, 0));
}

function boot(): void {
  if (booted || typeof window === "undefined") return;
  booted = true;
  ensureListening();
  const depth = overlayHistoryDepth();
  if (depth === 0) return;
  // A reload keeps the overlay history entries but drops React state, so the
  // overlays are closed. Walk back to the pre-overlay entry instead of leaving
  // a stale Back step that appears to do nothing. `history.go(-n)` fires one
  // popstate at the destination.
  ignorePop += 1;
  window.history.go(-depth);
}

/**
 * Reload after a session change (sign-in, sign-out, account delete).
 *
 * A plain reload while an overlay is open leaves the overlay entry current.
 * Boot then walks back onto the pre-reload document in the back-forward
 * cache, which still shows the old guest session. Drop the overlay entries
 * first, then replace the base entry so bootstrap runs against the new
 * cookie.
 */
export function reloadAfterIdentityChange(): void {
  if (typeof window === "undefined") return;
  const depth = overlayHistoryDepth();
  if (depth === 0) {
    window.location.reload();
    return;
  }
  discardingForReload = true;
  ignorePop += 1;
  const onPop = (): void => {
    window.removeEventListener("popstate", onPop);
    if (ignorePop > 0) ignorePop -= 1;
    window.location.replace(window.location.href);
  };
  window.addEventListener("popstate", onPop);
  window.history.go(-depth);
}

function pushOverlay(id: string): void {
  enqueue(() => {
    const stack = readStack();
    if (stack.includes(id)) return;
    writeStack([...stack, id], "push");
  });
}

function closeOverlayFromUi(id: string): void {
  if (discardingForReload) return;
  enqueue(() => {
    const stack = readStack();
    const index = stack.lastIndexOf(id);
    if (index === -1) return;
    if (index === stack.length - 1) {
      goBack();
      return;
    }
    // A parent closed while a child entry is still above it. Drop this id
    // from the current entry; the child close unwinds the top separately.
    writeStack(
      stack.filter((entry) => entry !== id),
      "replace",
    );
  });
}

function register(id: string, setOpen: OverlayListener): void {
  boot();
  records.set(id, {
    id,
    setOpen,
    open: false,
    mounted: true,
  });
  const timer = pendingUnmount.get(id);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    pendingUnmount.delete(id);
  }
}

function unregister(id: string): void {
  const record = records.get(id);
  if (!record) return;
  record.mounted = false;
  // Strict Mode remounts immediately. Wait a tick so a remount can reclaim
  // the record before we treat the overlay as gone.
  const timer = window.setTimeout(() => {
    pendingUnmount.delete(id);
    const current = records.get(id);
    if (!current || current.mounted) return;
    records.delete(id);
    if (current.open) closeOverlayFromUi(id);
  }, 0);
  pendingUnmount.set(id, timer);
}

/**
 * Bind one controlled overlay to the shared history stack.
 * `id` must be stable for the overlay instance. Pass `enabled: false` for an
 * uncontrolled overlay that does not participate.
 */
export function useOverlayHistory(options: {
  id: string;
  open: boolean;
  enabled?: boolean;
  setOpen: OverlayListener;
}): void {
  const { id, open, enabled = true, setOpen } = options;
  const setOpenRef = useRef(setOpen);
  useEffect(() => {
    setOpenRef.current = setOpen;
  });

  // Layout effects run before paint and before `requestAnimationFrame`, so a
  // close that unwinds history cannot race a follow-up overlay open scheduled
  // in the same turn (palette Enter → Settings, Settings → Sign in).
  useLayoutEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    register(id, (next) => setOpenRef.current(next));
    return () => unregister(id);
  }, [enabled, id]);

  useLayoutEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const record = records.get(id);
    if (!record) return;
    if (record.open === open) return;
    record.open = open;
    if (open) pushOverlay(id);
    else closeOverlayFromUi(id);
    // No dependency list: Back can mark the record closed while the overlay
    // refuses to close (unsaved settings). The parent `open` prop stays true,
    // so a dep-limited effect would not re-push the history entry.
  });
}
