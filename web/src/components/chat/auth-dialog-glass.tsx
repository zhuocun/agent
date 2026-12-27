"use client";

import { AuthDialog } from "@/components/chat/auth-dialog";
import type { ComponentProps } from "react";

export function AuthDialogGlass(
  props: ComponentProps<typeof AuthDialog> & {
    guestSignInCopy?: string | null;
  },
) {
  const { guestSignInCopy, ...rest } = props;
  void guestSignInCopy;
  return (
    <>
      <span hidden data-glass-mount="auth-dialog-glass" />
      <AuthDialog {...rest} />
    </>
  );
}
