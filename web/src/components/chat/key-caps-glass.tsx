"use client";

import type { JSX } from "react";

import { cn } from "@/lib/utils";
import { formatShortcut, usePlatform } from "@/lib/shortcut-format";
import type { ShortcutKeys } from "@/lib/use-keyboard-shortcuts";

import "./dialogs-glass.css";

export interface KeyCapsGlassProps {
  shortcut: ShortcutKeys;
  variant?: "compact" | "row";
  className?: string;
}

export function KeyCapsGlass({
  shortcut,
  variant = "compact",
  className,
}: KeyCapsGlassProps): JSX.Element {
  const { isMac } = usePlatform();
  const segments = formatShortcut(shortcut, isMac);

  if (variant === "row") {
    return (
      <span
        dir="ltr"
        aria-hidden
        className={cn("g-kc-row", className)}
      >
        {segments.map((segment, index) => (
          <span key={index} className="g-kc-row">
            <kbd className="g-kc">{segment}</kbd>
            {index < segments.length - 1 ? (
              <span className="g-kc">+</span>
            ) : null}
          </span>
        ))}
      </span>
    );
  }

  return (
    <span dir="ltr" aria-hidden className={cn("g-kc-row", className)}>
      {segments.map((segment, index) => (
        <kbd key={index} className="g-kc">
          {segment}
        </kbd>
      ))}
    </span>
  );
}
