"use client";

import type { ComponentProps, ComponentType } from "react";

import type { ShareDialog } from "@/components/chat/share-dialog";

export function ShareDialogGlass({
  current: Current,
  ...props
}: ComponentProps<typeof ShareDialog> & {
  current: ComponentType<ComponentProps<typeof ShareDialog>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="share-dialog-glass" />
      <Current {...props} />
    </>
  );
}
