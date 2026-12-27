"use client";

import { KeyCaps } from "@/components/chat/key-caps";
import type { ComponentProps } from "react";

export function KeyCapsGlass(props: ComponentProps<typeof KeyCaps>) {
  return <KeyCaps {...props} />;
}
