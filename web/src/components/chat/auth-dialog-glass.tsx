"use client";

import type { ComponentProps, ComponentType } from "react";

import type { AuthDialog } from "@/components/chat/auth-dialog";

export function AuthDialogGlass({
  current: Current,
  guestSignInCopy,
  ...props
}: ComponentProps<typeof AuthDialog> & {
  current: ComponentType<ComponentProps<typeof AuthDialog>>;
  guestSignInCopy?: string | null;
}) {
  void guestSignInCopy;
  return (
    <>
      <span hidden data-glass-mount="auth-dialog-glass" />
      <Current {...props} />
    </>
  );
}
