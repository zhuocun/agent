import { useEffect, useState, type RefObject } from "react";

import {
  loadDialogImpl,
  overlaysAreRequested,
  peekModule,
} from "@/lib/lazy-overlay";

const IDLE_CHECK_MS = 100;

// A press, menu or dialog that replacing the panel in `host` would drop.
export function hostInUse(host: HTMLElement): boolean {
  // A press that has not become a click yet.
  if (host.matches(":active")) return true;
  // An open menu, including one whose code is still loading.
  if (host.querySelector('[aria-haspopup][aria-expanded="true"]')) return true;
  if (document.querySelector('[role="menu"], [data-slot="dialog-content"]')) {
    return true;
  }
  // A dialog that a menu item asked for, before its code has arrived.
  return overlaysAreRequested() && !peekModule(loadDialogImpl);
}

// A replacement component can finish loading while the current one is in use.
// An idle host is swapped at once. A busy one is swapped after two idle checks
// in a row, so that a menu item that opens a dialog or a rename field has time
// to do it after the menu closes. The host is the parent of `markerRef`, which
// the caller renders while `loaded` is waiting.
export function useSwapWhenIdle(
  loaded: unknown,
  markerRef: RefObject<HTMLSpanElement | null>,
  inUse: (host: HTMLElement) => boolean = hostInUse,
): boolean {
  const [shown, setShown] = useState(() => loaded);

  useEffect(() => {
    const host = markerRef.current?.parentElement;
    if (!loaded || shown === loaded || !host) return;
    let neededChecks = 1;
    let idleChecks = 0;
    let timer = 0;
    const check = () => {
      if (inUse(host)) {
        neededChecks = 2;
        idleChecks = 0;
      } else {
        idleChecks += 1;
      }
      if (idleChecks === neededChecks) setShown(() => loaded);
      else timer = window.setTimeout(check, IDLE_CHECK_MS);
    };
    timer = window.setTimeout(check, 0);
    return () => window.clearTimeout(timer);
  }, [loaded, shown, markerRef, inUse]);

  return shown === loaded;
}
