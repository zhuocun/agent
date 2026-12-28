"use client";

import type { JSX } from "react";

import type { KeyCapsProps } from "@/components/chat/key-caps";
import { formatShortcut, usePlatform } from "@/lib/shortcut-format";

import "./dialogs-e2-glass.css";

export function KeyCapsGlass({
  shortcut,
  variant = "compact",
  className,
}: KeyCapsProps): JSX.Element {
  const { isMac } = usePlatform();
  const segments = formatShortcut(shortcut, isMac);
  const caps = segments.map((segment, index) => (
    <kbd key={`${segment}-${index}`} className="e2-kc kc">
      {segment}
    </kbd>
  ));

  if (variant === "row") {
    return (
      <span
        dir="ltr"
        aria-hidden
        data-glass-mount="key-caps-glass"
        className={className ? `e2-kc-row ${className}` : "e2-kc-row"}
      >
        {caps}
      </span>
    );
  }

  return (
    <span
      dir="ltr"
      aria-hidden
      data-glass-mount="key-caps-glass"
      className={className ? `e2-kc-row ${className}` : "e2-kc-row"}
    >
      {caps}
    </span>
  );
}
