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
  const releaseAfterClick = () => {
    // Remounting on pointerup replaces the trigger before click, so the
    // click is lost and the overlay never opens. Wait until click has run.
    window.setTimeout(() => {
      onPointerUp?.();
    }, 0);
  };
  const handlePointerDown = mergeHandler(props.onPointerDown, () => {
    onPointerHold?.();
  });
  const handlePointerUp = mergeHandler(props.onPointerUp, () => {
    releaseAfterClick();
  });
  const handlePointerCancel = mergeHandler(props.onPointerCancel, () => {
    onPointerUp?.();
  });
  const handleClick = mergeHandler(props.onClick, () => {
    if (!props.disabled) onIntent();
    onPointerUp?.();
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
        onPointerHold?.();
      }),
      onPointerUp: mergeHandler(child.props.onPointerUp, () => {
        releaseAfterClick();
      }),
      onPointerCancel: mergeHandler(child.props.onPointerCancel, () => {
        onPointerUp?.();
      }),
      onClick: mergeHandler(child.props.onClick, () => {
        if (!props.disabled) onIntent();
        onPointerUp?.();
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
  const [released, setReleased] = React.useState(implReady);

  const holdForPointer = React.useCallback(() => {
    pointerDownRef.current = true;
  }, []);

  const releasePointer = React.useCallback(() => {
    pointerDownRef.current = false;
    setReleased(true);
  }, []);

  React.useEffect(() => {
    if (implReady && !pointerDownRef.current) setReleased(true);
  }, [implReady]);

  return {
    mountImpl: implReady && released,
    holdForPointer,
    releasePointer,
  };
}
