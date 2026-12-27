"use client";

import type { ComponentProps } from "react";

import { ShortcutsBody } from "@/components/chat/shortcuts-dialog";
import { GlassSeam } from "@/lib/glass-seam";

export function ShortcutsBodyMount(props: ComponentProps<typeof ShortcutsBody>) {
  return (
    <GlassSeam surface="shortcuts-dialog" Current={ShortcutsBody} props={props} />
  );
}
