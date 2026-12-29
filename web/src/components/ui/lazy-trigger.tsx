"use client";

import * as React from "react";

type TriggerLikeProps = {
  render?: React.ReactNode;
  children?: React.ReactNode;
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLElement>;
  onPointerDown?: React.PointerEventHandler<HTMLElement>;
  onPointerUp?: React.PointerEventHandler<HTMLElement>;
  onPointerCancel?: React.PointerEventHandler<HTMLElement>;
  "data-lazy-trigger"?: string;
} & React.HTMLAttributes<HTMLElement>;

function mergeHandler<E>(
  theirs: ((event: E) => void) | undefined,
  ours: (event: E) => void,
): (event: E) => void {
  return (event) => {
    theirs?.(event);
    ours(event);
  };
}

// The hold has to outlive the trigger instance. When the deferred chunk
// finishes, React can replace the button while the pointer is still down.
// A ref on the old instance does not stop the new instance from mounting
// the real trigger, and the browser then drops the click because mousedown
// and mouseup land on different nodes.
let overlayPressHeld = false;
let overlayPressGeneration = 0;
const overlayPressListeners = new Set<() => void>();

function setOverlayPressHeld(next: boolean): void {
  if (overlayPressHeld === next) return;
  overlayPressHeld = next;
  for (const listener of overlayPressListeners) listener();
}

function beginOverlayPress(): void {
  overlayPressGeneration += 1;
  setOverlayPressHeld(true);
}

function endOverlayPress(generation: number): void {
  if (generation !== overlayPressGeneration) return;
  setOverlayPressHeld(false);
}

function subscribeOverlayPress(listener: () => void): () => void {
  overlayPressListeners.add(listener);
  return () => {
    overlayPressListeners.delete(listener);
  };
}

type PressFallback = {
  generation: number;
  timer: number;
  onClick: () => void;
  finish: () => void;
};

const pendingPressFallbacks = new Set<PressFallback>();

function clearPressFallback(fallback: PressFallback): void {
  if (!pendingPressFallbacks.has(fallback)) return;
  pendingPressFallbacks.delete(fallback);
  window.clearTimeout(fallback.timer);
  window.removeEventListener("click", fallback.onClick);
}

function runPressFallback(fallback: PressFallback): void {
  if (!pendingPressFallbacks.has(fallback)) return;
  clearPressFallback(fallback);
  fallback.finish();
}

// Tests can hold the ready step after the chunk has loaded, then release it
// while the placeholder is pressed. That is the window where a late swap
// drops the click. Production never sets this hold.
let overlayMountHeld = false;
const overlayMountListeners = new Set<() => void>();

function setOverlayMountHeld(next: boolean): void {
  if (overlayMountHeld === next) return;
  overlayMountHeld = next;
  for (const listener of overlayMountListeners) listener();
}

function subscribeOverlayMount(listener: () => void): () => void {
  overlayMountListeners.add(listener);
  return () => {
    overlayMountListeners.delete(listener);
  };
}

// Tests can keep a finished press's fallback from firing until the next
// press is already down, then flush it. Production never sets this hold.
let overlayPressFallbackHeld = false;

function flushPressFallbacks(): void {
  for (const fallback of [...pendingPressFallbacks]) {
    runPressFallback(fallback);
  }
}

if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  window.addEventListener("olune:overlay-mount-hold", (event) => {
    setOverlayMountHeld((event as CustomEvent<boolean>).detail === true);
  });
  window.addEventListener("olune:overlay-press-fallback-hold", (event) => {
    overlayPressFallbackHeld = (event as CustomEvent<boolean>).detail === true;
  });
  window.addEventListener("olune:overlay-press-fallback-flush", () => {
    flushPressFallbacks();
  });
}

export function PassthroughTrigger({
  props,
  onIntent,
  onPointerHold,
  onPointerUp,
  openOnArrow = false,
}: {
  props: TriggerLikeProps;
  onIntent: () => void;
  onPointerHold?: () => void;
  onPointerUp?: () => void;
  openOnArrow?: boolean;
}) {
  // The real trigger is a different DOM node, so removing a focused
  // placeholder drops focus to <body>. The root marks both with one id.
  const triggerId = props["data-lazy-trigger"];
  React.useLayoutEffect(() => {
    if (!triggerId) return;
    return () => {
      // Runs while the placeholder is still in the page.
      if (
        document.activeElement?.getAttribute("data-lazy-trigger") !== triggerId
      ) {
        return;
      }
      // The real trigger is in the page once this commit has finished.
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        document
          .querySelector<HTMLElement>(`[data-lazy-trigger="${triggerId}"]`)
          ?.focus({ preventScroll: true });
      });
    };
  }, [triggerId]);
  const finishGesture = () => {
    endOverlayPress(overlayPressGeneration);
    onPointerUp?.();
  };
  const releaseAfterClick = () => {
    // pointerup and click can be separate tasks. Releasing on the next
    // timer can swap the trigger before click and drop the open. Wait for
    // the click, and only then fall back if the click never arrives.
    // Capture the generation so a later press is not cleared by this timer.
    const generation = overlayPressGeneration;
    const fallback: PressFallback = {
      generation,
      timer: 0,
      onClick: () => {},
      finish: () => {
        endOverlayPress(generation);
        onPointerUp?.();
      },
    };
    fallback.onClick = () => {
      window.removeEventListener("click", fallback.onClick);
      fallback.finish();
    };
    fallback.timer = window.setTimeout(() => {
      if (overlayPressFallbackHeld) return;
      runPressFallback(fallback);
    }, 500);
    pendingPressFallbacks.add(fallback);
    window.addEventListener("click", fallback.onClick);
  };
  const handlePointerDown = mergeHandler(props.onPointerDown, () => {
    beginOverlayPress();
    onPointerHold?.();
  });
  const handlePointerUp = mergeHandler(props.onPointerUp, () => {
    releaseAfterClick();
  });
  const handlePointerCancel = mergeHandler(props.onPointerCancel, () => {
    finishGesture();
  });
  const handleClick = mergeHandler(props.onClick, () => {
    if (!props.disabled) onIntent();
    finishGesture();
  });
  const handleKeyDown = mergeHandler(props.onKeyDown, (event) => {
    if (props.disabled) return;
    // Enter is left to the click it causes. Opening here as well can swap in
    // the real trigger first, and that click then closes what just opened.
    if (
      event.key === " " ||
      (openOnArrow && (event.key === "ArrowDown" || event.key === "ArrowUp"))
    ) {
      onIntent();
    }
  });

  if (React.isValidElement(props.render)) {
    const child = props.render as React.ReactElement<TriggerLikeProps>;
    return React.cloneElement(child, {
      "data-lazy-trigger": triggerId,
      "aria-haspopup": props["aria-haspopup"] ?? child.props["aria-haspopup"],
      "aria-expanded": props["aria-expanded"] ?? child.props["aria-expanded"],
      onPointerDown: mergeHandler(child.props.onPointerDown, () => {
        beginOverlayPress();
        onPointerHold?.();
      }),
      onPointerUp: mergeHandler(child.props.onPointerUp, () => {
        releaseAfterClick();
      }),
      onPointerCancel: mergeHandler(child.props.onPointerCancel, () => {
        finishGesture();
      }),
      onClick: mergeHandler(child.props.onClick, () => {
        if (!props.disabled) onIntent();
        finishGesture();
      }),
      onKeyDown: mergeHandler(child.props.onKeyDown, (event) => {
        if (props.disabled) return;
        if (
          event.key === " " ||
          (openOnArrow && (event.key === "ArrowDown" || event.key === "ArrowUp"))
        ) {
          onIntent();
        }
      }),
    });
  }

  const {
    render: _render,
    children,
    ...rest
  } = props;
  void _render;
  return (
    <button
      type="button"
      {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}
      onPointerDown={handlePointerDown as React.PointerEventHandler<HTMLButtonElement>}
      onPointerUp={handlePointerUp as React.PointerEventHandler<HTMLButtonElement>}
      onPointerCancel={handlePointerCancel as React.PointerEventHandler<HTMLButtonElement>}
      onClick={handleClick as React.MouseEventHandler<HTMLButtonElement>}
      onKeyDown={handleKeyDown as React.KeyboardEventHandler<HTMLButtonElement>}
    >
      {children}
    </button>
  );
}

export function useDeferredOverlayMount(implReady: boolean): {
  mountImpl: boolean;
  holdForPointer: () => void;
  releasePointer: () => void;
  triggerId: string;
} {
  const triggerId = React.useId();
  const pointerDownRef = React.useRef(false);
  const [released, setReleased] = React.useState(
    () => implReady && !overlayPressHeld,
  );
  const [, setPressEpoch] = React.useState(0);

  React.useEffect(() => {
    return subscribeOverlayPress(() => {
      if (!overlayPressHeld && implReady && !pointerDownRef.current) {
        setReleased(true);
      }
      setPressEpoch((epoch) => epoch + 1);
    });
  }, [implReady]);

  React.useEffect(() => {
    return subscribeOverlayMount(() => {
      setPressEpoch((epoch) => epoch + 1);
    });
  }, []);

  const holdForPointer = React.useCallback(() => {
    pointerDownRef.current = true;
  }, []);

  const releasePointer = React.useCallback(() => {
    pointerDownRef.current = false;
    setReleased(true);
  }, []);

  React.useEffect(() => {
    if (implReady && !pointerDownRef.current && !overlayPressHeld) {
      setReleased(true);
    }
  }, [implReady]);

  // A press delays the first mount only. Unmounting an overlay that is on
  // screen drops whatever is pressed inside it, such as a menu button in a
  // drawer. The test hold does bring the placeholder back.
  const ready =
    implReady && released && !overlayPressHeld && !overlayMountHeld;
  const [mounted, setMounted] = React.useState(false);
  // Adjusted while rendering, so it commits together with the mount it records.
  if (ready && !mounted) setMounted(true);
  if (overlayMountHeld && mounted) setMounted(false);

  return {
    mountImpl: ready || (mounted && !overlayMountHeld),
    holdForPointer,
    releasePointer,
    triggerId,
  };
}
