"use client";

import * as React from "react";

type TriggerLikeProps = {
  render?: React.ReactNode;
  children?: React.ReactNode;
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLElement>;
  onPointerDown?: React.PointerEventHandler<HTMLElement>;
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
  openOnArrow = false,
}: {
  props: TriggerLikeProps;
  onIntent: () => void;
  openOnArrow?: boolean;
}) {
  const handlePointerDown = mergeHandler(props.onPointerDown, () => {
    onIntent();
  });
  const handleClick = mergeHandler(props.onClick, () => {
    if (!props.disabled) onIntent();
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
        onIntent();
      }),
      onClick: mergeHandler(child.props.onClick, () => {
        if (!props.disabled) onIntent();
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
      onClick={handleClick as React.MouseEventHandler<HTMLButtonElement>}
      onKeyDown={handleKeyDown as React.KeyboardEventHandler<HTMLButtonElement>}
    >
      {children}
    </button>
  );
}
