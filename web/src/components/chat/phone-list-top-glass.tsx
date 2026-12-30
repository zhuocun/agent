"use client";

// The head of the phone's chat list: the fixed buttons, the large title that
// scrolls with the rows and the small one that takes its place. Shared by the
// glass sidebar and its placeholder, so that nothing moves when one replaces
// the other.

import {
  useLayoutEffect,
  useRef,
  type JSX,
  type ReactNode,
} from "react";

import {
  ClearFilter,
  SearchFilters,
} from "@/components/chat/chat-list-rows-glass";
import { useOwnListHeading } from "@/lib/glass-shell-context";

// The small title fades in over this much scrolling.
const FADE_PX = 32;

export function PhoneListTop({
  title,
  selecting = false,
  view,
  children,
}: {
  // The small title; null while searching.
  title: string | null;
  // The title is then the count of selected chats, shown all the time.
  selecting?: boolean;
  // Changes when the list shows something else, which starts it at the top.
  view: string;
  // The buttons.
  children?: ReactNode;
}): JSX.Element {
  useOwnListHeading();
  const edgeRef = useRef<HTMLDivElement | null>(null);
  const smallRef = useRef<HTMLSpanElement | null>(null);
  const viewRef = useRef(view);

  useLayoutEffect(() => {
    const edge = edgeRef.current;
    const scroll =
      edge?.parentElement?.querySelector<HTMLElement>(".g-list-scroll");
    if (!edge || !scroll) return;
    const update = () => {
      edge.classList.toggle("on", scroll.scrollTop > 3);
      const small = smallRef.current;
      if (!small) return;
      let opacity = selecting ? 1 : 0;
      const large = scroll.querySelector<HTMLElement>(".g-chats-title");
      if (!selecting && large) {
        const style = getComputedStyle(large);
        // The title's own height, in whole pixels as its lines are. The box
        // is laid out in fractions of one, which clientHeight rounds away.
        const height = Math.round(
          large.getBoundingClientRect().height -
            parseFloat(style.paddingTop) -
            parseFloat(style.paddingBottom),
        );
        const end = height + 11;
        opacity = (scroll.scrollTop - end + FADE_PX) / FADE_PX;
      }
      small.style.opacity = String(Math.min(1, Math.max(0, opacity)));
      // Centred where it fits between the buttons.
      small.style.left = "";
      if (small.scrollWidth > small.clientWidth) small.style.left = "72px";
    };
    if (viewRef.current !== view) {
      viewRef.current = view;
      scroll.scrollTop = 0;
    }
    update();
    scroll.addEventListener("scroll", update, { passive: true });
    // The title's height changes with its words, the width and the text size.
    const observer = new ResizeObserver(update);
    observer.observe(scroll);
    if (scroll.firstElementChild) observer.observe(scroll.firstElementChild);
    return () => {
      scroll.removeEventListener("scroll", update);
      observer.disconnect();
    };
  });

  return (
    <>
      <div ref={edgeRef} className="g-edge-top g-list-edge" aria-hidden="true">
        <i className="g-edge-blur" />
        <i className="g-edge-fade" />
      </div>
      <div className="g-list-top">
        {title === null ? null : (
          <span
            ref={smallRef}
            className="g-bar-title"
            aria-hidden={selecting ? undefined : true}
          >
            {title}
          </span>
        )}
        {children}
      </div>
    </>
  );
}

// The first thing in the scrolled list.
export function PhoneListHeading({
  title,
  searching,
  onOpenFilters,
  filter,
  filterHeld,
  onClearFilter,
}: {
  title: string;
  searching: boolean;
  onOpenFilters: () => void;
  // The kind of filter on the list, if any.
  filter: "Archived" | "Project" | "Tag" | null;
  filterHeld?: boolean;
  onClearFilter: () => void;
}): JSX.Element {
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  if (searching) {
    return (
      <>
        <h1 className="g-vh">Search</h1>
        <SearchFilters onOpen={onOpenFilters} />
      </>
    );
  }
  return (
    <div className="g-lh">
      <h1 ref={headingRef} className="g-chats-title" tabIndex={-1}>
        {title}
      </h1>
      {filter ? (
        <ClearFilter
          kind={filter}
          disabled={filterHeld}
          onClear={() => {
            onClearFilter();
            // The button goes; the heading says what is shown now.
            headingRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </div>
  );
}
