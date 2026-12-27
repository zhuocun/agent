"use client";

import { ShareDialog } from "@/components/chat/share-dialog";
import type { ComponentProps } from "react";

export function ShareDialogGlass(props: ComponentProps<typeof ShareDialog>) {
  return (
    <>
      <span hidden data-glass-mount="share-dialog-glass" />
      <ShareDialog {...props} />
    </>
  );
}
