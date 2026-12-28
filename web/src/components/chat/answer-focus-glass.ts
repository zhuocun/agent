import type { MouseEvent } from "react";

// A decision removes the button that was pressed. Keep focus in the
// conversation: on the answer that follows, also when the streaming bubble is
// swapped for the saved one. The person's next action ends this.
export function handOffFocus(event: MouseEvent<HTMLElement>): void {
  const button = (event.target as HTMLElement).closest("button");
  const row = button?.closest<HTMLElement>('[data-testid="message-list-row"]');
  const list = row?.parentElement;
  if (!button || !row || !list) return;
  let held: HTMLElement | null = null;
  const stop = () => {
    observer.disconnect();
    for (const type of ["pointerdown", "keydown"] as const) {
      document.removeEventListener(type, stop, true);
    }
  };
  const place = () => {
    if (!row.isConnected) return stop();
    const active = document.activeElement;
    const lost =
      !active || active === document.body || active === button;
    if (!lost && active !== held) return stop();
    // A vanished card or disabled button reads as focused until the browser
    // moves on, so go by what is on screen.
    const next =
      row.nextElementSibling?.querySelector<HTMLElement>(
        '[data-testid="assistant-message"]',
      ) ?? row.querySelector<HTMLElement>('[data-testid="plan-gate-note"]');
    if (!next || next === active) return;
    held = next;
    next.tabIndex = -1;
    next.focus({ preventScroll: true });
  };
  const observer = new MutationObserver(place);
  observer.observe(list, { childList: true, subtree: true });
  // After the press that got us here.
  window.setTimeout(() => {
    for (const type of ["pointerdown", "keydown"] as const) {
      document.addEventListener(type, stop, true);
    }
  });
}
