"use client";

// When an answer stops to wait for approval, scroll its buttons clear of the
// composer once, unless the reader is busy with something else.

import { useCallback, useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/lib/motion";

// Where the button row rests above the composer, and the least room it needs
// before Jump to latest stops pointing at it. Jump itself sits in between.
const REST_ABOVE_PX = 68;
const CLEAR_ABOVE_PX = 12;
// Below the toolbar, for a block too tall to show with its title.
const TITLE_GAP_PX = 20;
const TITLE_GAP_NOTICE_PX = 72;

const BUTTON_ROW = ".g-d-btns[data-tool-call-id]";
// The waiting rows as last seen; a streaming answer leaves this unchanged.
function waitingKey(scroller: HTMLElement): string {
  return [...scroller.querySelectorAll<HTMLElement>(BUTTON_ROW)]
    .map((row) => row.dataset.toolCallId)
    .join();
}
const OVERLAYS =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .g-shell-list-screen, .g-shell-list-float, .g-shell-details-float, .g-shell-compare-screen';
export const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

function cssPx(node: Element, name: string, fallback: number): number {
  const value = Number.parseFloat(getComputedStyle(node).getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
}

function composerTop(scroller: HTMLElement): number {
  const view = window.visualViewport;
  const bottom = view ? view.offsetTop + view.height : window.innerHeight;
  return bottom - cssPx(scroller, "--dockb", 68);
}

// The entering row is still rising, so read where it comes to rest.
function riseOf(node: Element): number {
  const item = node.closest("li");
  return item
    ? new DOMMatrixReadOnly(getComputedStyle(item).transform).m42
    : 0;
}

export function pendingButtonRow(scroller: HTMLElement): HTMLElement | null {
  return scroller.querySelector<HTMLElement>(BUTTON_ROW);
}

export function isRowCovered(scroller: HTMLElement, row: Element): boolean {
  const bottom = row.getBoundingClientRect().bottom - riseOf(row);
  return bottom > composerTop(scroller) - CLEAR_ABOVE_PX + 0.5;
}

/** How far to scroll to rest the row above the composer. */
export function distanceToRow(scroller: HTMLElement, row: Element): number {
  const bottom = row.getBoundingClientRect().bottom - riseOf(row);
  return bottom - (composerTop(scroller) - REST_ABOVE_PX);
}

function revealDistance(scroller: HTMLElement, row: Element): number {
  const down = distanceToRow(scroller, row);
  const title = row.closest(".g-d-block")?.querySelector("h2");
  const toolbar = document.querySelector('header[aria-label="Chat toolbar"]');
  if (!title || !toolbar) return down;
  const gap =
    cssPx(document.documentElement, "--nt", 0) > 0
      ? TITLE_GAP_NOTICE_PX
      : TITLE_GAP_PX;
  const room =
    title.getBoundingClientRect().top -
    riseOf(title) -
    (toolbar.getBoundingClientRect().bottom + gap);
  return Math.min(down, room);
}

// Text of this turn above the card, which a resumed approval leaves in an
// earlier answer, that still runs under the composer.
function hasUnreadText(scroller: HTMLElement, row: Element): boolean {
  const block = row.closest(".g-d-block");
  if (!block) return false;
  const precedes = (node: Element) =>
    Boolean(
      node.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
  const question = [
    ...scroller.querySelectorAll('[data-message-role="user"]'),
  ].findLast(precedes);
  const line = composerTop(scroller);
  return [...scroller.querySelectorAll('[data-testid="assistant-answer"]')].some(
    (text) =>
      precedes(text) &&
      (!question ||
        Boolean(
          question.compareDocumentPosition(text) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        )) &&
      text.getBoundingClientRect().bottom > line,
  );
}

function overlayOpen(): boolean {
  return [...document.querySelectorAll(OVERLAYS)].some(
    (node) =>
      node.getClientRects().length > 0 &&
      getComputedStyle(node).visibility !== "hidden",
  );
}

export function useApprovalRevealGlass({
  scroller,
  idsKey,
  lastId,
  lastIndex,
  lastStatus,
  onChange,
  onReveal,
}: {
  scroller: HTMLElement | null;
  idsKey: string;
  lastId: string | null;
  lastIndex: number;
  lastStatus: string | null;
  onChange: () => void;
  // Called just before the list is scrolled to the buttons.
  onReveal: (smooth: boolean) => void;
}): { noteJump: () => void } {
  // Set only for a pause seen happening, never for one found on opening a chat.
  const armedRef = useRef(false);
  const lastRef = useRef<{
    id: string | null;
    index: number;
    status: string | null;
  } | null>(null);
  const handledRef = useRef(new Set<string>());
  const scrolledRef = useRef(false);
  const pressedRef = useRef(false);
  const movingRef = useRef(false);
  const seenRef = useRef("");
  const localsRef = useRef(new Set<string>());
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  const onRevealRef = useRef(onReveal);
  useEffect(() => {
    onRevealRef.current = onReveal;
  }, [onReveal]);

  // A send, edit or regenerate brings a new local id.
  useEffect(() => {
    const locals = idsKey.split("\n").filter((id) => id.startsWith("local-"));
    if (locals.some((id) => !localsRef.current.has(id))) {
      scrolledRef.current = false;
      handledRef.current.clear();
    }
    localsRef.current = new Set(locals);
  }, [idsKey]);

  const check = useCallback(() => {
    if (!scroller) return;
    seenRef.current = waitingKey(scroller);
    const row = pendingButtonRow(scroller);
    scroller
      .querySelector(".g-msg-col")
      ?.toggleAttribute("data-approval-pending", row !== null);
    onChangeRef.current();
    if (!row || !armedRef.current) return;
    const rows = [...scroller.querySelectorAll<HTMLElement>(BUTTON_ROW)];
    const fresh = rows.find(
      (node) => !handledRef.current.has(node.dataset.toolCallId!),
    );
    if (!fresh) return;
    for (const node of rows) handledRef.current.add(node.dataset.toolCallId!);
    // Two frames: the form's own focus and this answer's layout settle first.
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        if (
          !fresh.isConnected ||
          scrolledRef.current ||
          pressedRef.current ||
          overlayOpen() ||
          window.getSelection()?.toString() ||
          hasUnreadText(scroller, fresh)
        ) {
          return;
        }
        const distance = revealDistance(scroller, fresh);
        if (distance <= 0.5) return;
        const smooth = !prefersReducedMotion();
        movingRef.current = smooth;
        onRevealRef.current(smooth);
        scroller.scrollTo({
          top: scroller.scrollTop + distance,
          behavior: smooth ? "smooth" : "auto",
        });
      }),
    );
  }, [scroller]);

  useEffect(() => {
    const last = lastRef.current;
    const wasLive =
      last !== null &&
      (last.status === "submitted" || last.status === "streaming") &&
      last.index === lastIndex &&
      (last.id === lastId || Boolean(last.id?.startsWith("local-")));
    if (lastStatus !== "awaiting_approval") armedRef.current = false;
    else if (wasLive) armedRef.current = true;
    else if (last?.index !== lastIndex) armedRef.current = false;
    lastRef.current = { id: lastId, index: lastIndex, status: lastStatus };
    check();
  }, [check, lastId, lastIndex, lastStatus]);

  useEffect(() => {
    if (!scroller) return;
    // The buttons can arrive after the status, with their own chunk.
    // Only a change of rows matters here: check() reads layout.
    const observer = new MutationObserver(() => {
      if (waitingKey(scroller) !== seenRef.current) check();
    });
    observer.observe(scroller, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [check, scroller]);

  useEffect(() => {
    if (!scroller) return;
    const stop = () => {
      if (!movingRef.current) return;
      movingRef.current = false;
      scroller.scrollTo({ top: scroller.scrollTop, behavior: "instant" });
    };
    const userScroll = () => {
      stop();
      scrolledRef.current = true;
    };
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        SCROLL_KEYS.has(event.key) &&
        !target.closest("input, textarea, button")
      ) {
        userScroll();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      pressedRef.current = true;
      // The scrollbar lies outside the client box.
      if (event.target === scroller && event.offsetX >= scroller.clientWidth) {
        userScroll();
      }
    };
    const release = () => {
      pressedRef.current = false;
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element;
      if (target.closest(`${BUTTON_ROW} button`)) scrolledRef.current = false;
    };
    const onFocus = (event: FocusEvent) => {
      const target = event.target as Element;
      if (target.matches(`${BUTTON_ROW} button:focus-visible`)) {
        target.scrollIntoView({ block: "nearest" });
      }
    };
    const onScrollEnd = () => {
      movingRef.current = false;
    };
    const passive = { passive: true } as const;
    scroller.addEventListener("wheel", userScroll, passive);
    scroller.addEventListener("touchstart", stop, passive);
    scroller.addEventListener("touchmove", userScroll, passive);
    scroller.addEventListener("keydown", onKey);
    scroller.addEventListener("click", onClick, true);
    scroller.addEventListener("focusin", onFocus);
    scroller.addEventListener("scrollend", onScrollEnd);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("touchend", release, true);
    return () => {
      scroller.removeEventListener("wheel", userScroll);
      scroller.removeEventListener("touchstart", stop);
      scroller.removeEventListener("touchmove", userScroll);
      scroller.removeEventListener("keydown", onKey);
      scroller.removeEventListener("click", onClick, true);
      scroller.removeEventListener("focusin", onFocus);
      scroller.removeEventListener("scrollend", onScrollEnd);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("touchend", release, true);
    };
  }, [scroller]);

  const noteJump = useCallback(() => {
    scrolledRef.current = false;
  }, []);
  return { noteJump };
}
