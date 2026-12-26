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
const overlayPressListeners = new Set<() => void>();

function setOverlayPressHeld(next: boolean): void {
  if (overlayPressHeld === next) return;
  overlayPressHeld = next;
  for (const listener of overlayPressListeners) listener();
}

function subscribeOverlayPress(listener: () => void): () => void {
  overlayPressListeners.add(listener);
  return () => {
    overlayPressListeners.delete(listener);
  };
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
  const finishGesture = () => {
    setOverlayPressHeld(false);
    onPointerUp?.();
  };
  const releaseAfterClick = () => {
    // pointerup and click can be separate tasks. Releasing on the next
    // timer can swap the trigger before click and drop the open. Wait for
    // the click, and only then fall back if the click never arrives.
    const onClick = () => {
      window.removeEventListener("click", onClick);
      finishGesture();
    };
    window.addEventListener("click", onClick);
    window.setTimeout(() => {
      window.removeEventListener("click", onClick);
      finishGesture();
    }, 500);
  };
  const handlePointerDown = mergeHandler(props.onPointerDown, () => {
    setOverlayPressHeld(true);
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
    if (
      event.key === "Enter" ||
      event.key === " " ||
      (openOnArrow && (event.key === "ArrowDown" || event.key === "ArrowUp"))
    ) {
      onIntent();
    }
  });

  if (React.isValidElement(props.render)) {
    const child = props.render as React.ReactElement<TriggerLikeProps>;
    return React.cloneElement(child, {
      "aria-haspopup": props["aria-haspopup"] ?? child.props["aria-haspopup"],
      "aria-expanded": props["aria-expanded"] ?? child.props["aria-expanded"],
      onPointerDown: mergeHandler(child.props.onPointerDown, () => {
        setOverlayPressHeld(true);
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
          event.key === "Enter" ||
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
} {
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

  return {
    mountImpl: implReady && released && !overlayPressHeld,
    holdForPointer,
    releasePointer,
  };
}
