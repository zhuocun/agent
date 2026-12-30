import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";

import {
  loadDialogImpl,
  overlaysAreRequested,
  peekModule,
} from "@/lib/lazy-overlay";
import { pressed } from "@/lib/when-no-press";

const IDLE_CHECK_MS = 100;

// A press, menu or dialog that replacing the panel in `host` would drop.
// Pass false for `mayAwaitDialog` when nothing in the panel has been used.
export function hostInUse(
  host: HTMLElement,
  mayAwaitDialog = true,
): boolean {
  // A press that has not become a click yet. A finger is down before anything
  // is :active, and a held Space marks only the button.
  if (pressed()) return true;
  if (host.matches(":active") || host.querySelector(":active")) return true;
  // An open menu, including one whose code is still loading.
  if (host.querySelector('[aria-haspopup][aria-expanded="true"]')) return true;
  if (document.querySelector('[role="menu"], [data-slot="dialog-content"]')) {
    return true;
  }
  // A dialog that a menu item asked for, before its code has arrived.
  return (
    mayAwaitDialog && overlaysAreRequested() && !peekModule(loadDialogImpl)
  );
}

// Names the focused control so that the same one can be found after the swap.
function focusedControl(host: HTMLElement): string | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !host.contains(active)) return null;
  const { testid } = active.dataset;
  const label = active.getAttribute("aria-label");
  const own = testid
    ? `[data-testid="${CSS.escape(testid)}"]`
    : label
      ? `[aria-label="${CSS.escape(label)}"]`
      : "button";
  const chat = active.closest<HTMLElement>("[data-conversation-id]")?.dataset
    .conversationId;
  return chat ? `[data-conversation-id="${CSS.escape(chat)}"] ${own}` : own;
}

// Returns a function that puts the list's scroll position, and focus and the
// caret on the matching control, back once the panel in `host` is replaced.
function holdPlace(host: HTMLElement): () => void {
  const scrolled = host.querySelector(".g-list-scroll")?.scrollTop;
  const control = focusedControl(host);
  const { selectionStart, selectionEnd } = (document.activeElement ??
    {}) as HTMLInputElement;
  return () => {
    const list = host.querySelector(".g-list-scroll");
    if (list && scrolled) list.scrollTop = scrolled;
    // The swap replaces every control, which drops focus to the page.
    if (!control || document.activeElement !== document.body) return;
    const target =
      host.querySelector<HTMLElement>(control) ??
      host.querySelector<HTMLElement>("button");
    target?.focus({ preventScroll: true });
    if (target instanceof HTMLInputElement) {
      target.setSelectionRange(selectionStart, selectionEnd);
    }
  };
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
  const focusRef = useRef<(() => void) | null>(null);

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
      if (idleChecks === neededChecks) {
        focusRef.current = holdPlace(host);
        // In this task: a render left for later lets a press land on the panel
        // that is about to be replaced.
        flushSync(() => setShown(() => loaded));
      } else {
        timer = window.setTimeout(check, IDLE_CHECK_MS);
      }
    };
    timer = window.setTimeout(check, 0);
    return () => window.clearTimeout(timer);
  }, [loaded, shown, markerRef, inUse]);

  useLayoutEffect(() => {
    focusRef.current?.();
    focusRef.current = null;
  }, [shown]);

  return shown === loaded;
}
