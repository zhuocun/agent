"use client";

import { ShortcutsBody } from "@/components/chat/shortcuts-dialog";
import type { ComponentProps } from "react";

export function ShortcutsBodyGlass(props: ComponentProps<typeof ShortcutsBody>) {
  return <ShortcutsBody {...props} />;
}
