"use client";

import { useFeatureModule } from "@/components/chat/lazy-chat-surfaces";
import { loadAuthDialog } from "@/lib/lazy-overlay";

import type { AuthDialogProps } from "./auth-dialog-impl";

export type { AuthDialogProps };

// The form loads on demand. Once loaded it stays mounted while closed, so
// later opens behave like a statically imported dialog.
export function AuthDialog(props: AuthDialogProps) {
  const mod = useFeatureModule(loadAuthDialog, props.open);
  if (!mod) return null;
  return <mod.AuthDialog {...props} />;
}
