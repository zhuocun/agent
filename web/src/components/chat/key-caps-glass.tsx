"use client";

import { KeyCaps } from "@/components/chat/key-caps";
import type { ComponentProps } from "react";

export function KeyCapsGlass(props: ComponentProps<typeof KeyCaps>) {
  return (
    <>
      <span hidden data-glass-mount="key-caps-glass" />
      <KeyCaps {...props} />
    </>
  );
}
