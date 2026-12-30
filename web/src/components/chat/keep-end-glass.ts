// An opening keyboard makes the list shorter and lifts the composer. An end of
// the last answer that was in view, or nearly, stays as far above it.

const NEAR_PX = 60;

export interface EndPlace {
  width: number;
  height: number;
  top: number;
  // From the scroller's top: where the end rests above the composer, and where it is.
  rest: number;
  end: number;
}

function paddingBottomPx(node: Element): number {
  return Number.parseFloat(getComputedStyle(node).paddingBottom) || 0;
}

/** `padded` holds the room the composer covers; `endY` is the end on screen. */
export function readEndPlace(
  scroller: HTMLElement,
  padded: Element,
  endY: number,
): EndPlace {
  return {
    width: scroller.clientWidth,
    height: scroller.clientHeight,
    top: scroller.scrollTop,
    rest: scroller.clientHeight - paddingBottomPx(padded),
    end: endY - scroller.getBoundingClientRect().top,
  };
}

/**
 * Call when the list may have resized. Returns true if it only got shorter, and
 * has then placed it: blank space under the end is used up first.
 */
export function keepEnd(
  scroller: HTMLElement,
  padded: Element,
  before: EndPlace | null,
): boolean {
  if (
    !before ||
    before.width !== scroller.clientWidth ||
    scroller.clientHeight >= before.height
  ) {
    return false;
  }
  const behind = before.end - before.rest;
  const lost = before.rest - (scroller.clientHeight - paddingBottomPx(padded));
  const move =
    before.end > 0 && behind <= NEAR_PX ? lost + Math.min(behind, 0) : 0;
  // From where it was, so a scroll the browser made itself does not add to it.
  scroller.scrollTop = before.top + Math.max(0, move);
  return true;
}
