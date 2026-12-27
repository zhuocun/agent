"use client";

import { KeyCapsGlass } from "@/components/chat/key-caps-glass";
import { ShortcutsBody } from "@/components/chat/shortcuts-dialog";
import type { ComponentProps } from "react";

export function ShortcutsBodyGlass(
  props: ComponentProps<typeof ShortcutsBody>,
) {
  return (
    <>
      <span hidden data-glass-mount="shortcuts-dialog-glass" />
      <ShortcutsBody {...props} KeyCapsComponent={KeyCapsGlass} />
    </>
  );
}
