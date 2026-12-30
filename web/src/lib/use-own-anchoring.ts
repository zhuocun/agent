"use client";

// Scroll anchoring for browsers that have none (Safari before 27): when content
// above what the reader sees changes height, move scrollTop by as much.
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

const ROWS = '[data-testid="message-list-row"]';
// An element out of the flow moves with something else.
const OUT_OF_FLOW = /absolute|fixed|sticky/;

interface Held {
  node: Element;
  // Its top within the content, which scrolling does not change.
  at: number;
}

interface Options {
  scroller: HTMLElement | null;
  contentRef: RefObject<HTMLElement | null>;
  // When a smooth scroll under way will be over, in performance.now() time.
  glideUntilRef: RefObject<number>;
  // True while the list places the position itself. `resized` says the
  // scroller changed size since the last look.
  busy: (resized: boolean) => boolean;
}

const anchorsItself = () => CSS.supports("overflow-anchor", "auto");

export function useOwnAnchoring({
  scroller,
  contentRef,
  glideUntilRef,
  busy,
}: Options): void {
  // The element crossing the top edge and its ancestors up to the row, then the
  // first element that starts in view. The last one still on the page is used.
  const held = useRef<Held[]>([]);
  const size = useRef({ width: 0, height: 0 });
  const wrote = useRef(-1);
  const busyRef = useRef(busy);
  const correctRef = useRef<() => void>(() => {});
  const afterGlide = useRef(0);
  useLayoutEffect(() => {
    busyRef.current = busy;
  });

  const placeOf = useCallback(
    (node: Element) =>
      node.getBoundingClientRect().top -
      contentRef.current!.getBoundingClientRect().top,
    [contentRef],
  );

  const hold = useCallback(() => {
    const content = contentRef.current;
    if (!scroller || !content) return;
    const { top: edge, bottom } = scroller.getBoundingClientRect();
    let node: Element | undefined = [...content.querySelectorAll(ROWS)].find(
      (row) => row.getBoundingClientRect().bottom > edge,
    );
    const chain: Held[] = [];
    while (node) {
      chain.push({ node, at: placeOf(node) });
      if (node.getBoundingClientRect().top >= edge) break;
      node = [...node.children].find((child) => {
        const box = child.getBoundingClientRect();
        return (
          box.height > 0 &&
          box.bottom > edge &&
          !OUT_OF_FLOW.test(getComputedStyle(child).position)
        );
      });
    }
    // A block cut off by the top edge can rewrap, so hold the first one that
    // starts inside the view when there is one, as browsers do.
    const lowest = chain.at(-1);
    if (lowest && lowest.node.getBoundingClientRect().top < edge) {
      const whole = [
        ...content.querySelectorAll(`${ROWS}, ${ROWS} *`),
      ].find((item) => {
        const box = item.getBoundingClientRect();
        return (
          box.height > 0 &&
          box.top >= edge &&
          box.top < bottom &&
          !OUT_OF_FLOW.test(getComputedStyle(item).position)
        );
      });
      if (whole) chain.push({ node: whole, at: placeOf(whole) });
    }
    held.current = chain;
  }, [contentRef, placeOf, scroller]);

  const correct = useCallback(() => {
    if (!scroller || !contentRef.current || anchorsItself()) return;
    const { clientWidth: width, clientHeight: height } = scroller;
    const before = size.current;
    const turned = before.width !== 0 && before.width !== width;
    const resized = turned || (before.height !== 0 && before.height !== height);
    size.current = { width, height };

    // Keep what is held until a smooth scroll is over, then make up what moved
    // meanwhile: its target was set before.
    const left = glideUntilRef.current - performance.now();
    if (left > 0) {
      window.clearTimeout(afterGlide.current);
      afterGlide.current = window.setTimeout(
        () => correctRef.current(),
        left + 20,
      );
      if (!held.current.some((entry) => entry.node.isConnected)) hold();
      return;
    }

    const last = held.current.findLast((entry) => entry.node.isConnected);
    if (last && !busyRef.current(resized)) {
      const moved = placeOf(last.node) - last.at;
      if (Math.abs(moved) >= 1) {
        scroller.scrollBy({ top: moved, behavior: "instant" });
        wrote.current = scroller.scrollTop;
      }
    }
    // Keep the same text through a rotation and back: choose again only once
    // the reader scrolls.
    if (turned) wrote.current = scroller.scrollTop;
    const ours = Math.abs(scroller.scrollTop - wrote.current) < 1;
    const kept = held.current.filter((entry) => entry.node.isConnected);
    if (ours && kept.length > 0) {
      held.current = kept.map(({ node }) => ({ node, at: placeOf(node) }));
    } else {
      hold();
    }
  }, [contentRef, glideUntilRef, hold, placeOf, scroller]);
  useLayoutEffect(() => {
    correctRef.current = correct;
  }, [correct]);
  useEffect(() => () => window.clearTimeout(afterGlide.current), []);

  // Rows mounting and unmounting, before the change is painted.
  useLayoutEffect(correct);

  useEffect(() => {
    const content = contentRef.current;
    if (!scroller || !content || anchorsItself()) return;
    // Sizes that change without a render, such as a picture arriving.
    const observer = new ResizeObserver(correct);
    observer.observe(content);
    observer.observe(scroller);
    // Places are within the content, so this is safe mid-scroll, and a resize
    // whose scroll event arrives first is not lost.
    scroller.addEventListener("scroll", correct, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", correct);
    };
  }, [contentRef, correct, scroller]);
}
