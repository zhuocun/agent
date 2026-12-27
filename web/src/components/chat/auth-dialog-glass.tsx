"use client";

import { AuthDialog } from "@/components/chat/auth-dialog";
import type { ComponentProps } from "react";

export function AuthDialogGlass(props: ComponentProps<typeof AuthDialog>) {
  return <AuthDialog {...props} />;
}
