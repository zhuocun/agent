"use client";

import type { ComponentProps } from "react";

import { KeyCaps } from "@/components/chat/key-caps";
import { GlassSeam } from "@/lib/glass-seam";

export function KeyCapsMount(props: ComponentProps<typeof KeyCaps>) {
  return <GlassSeam surface="key-caps" Current={KeyCaps} props={props} />;
}
