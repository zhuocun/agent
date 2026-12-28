"use client";

import { useFeatureModule } from "@/components/chat/lazy-chat-surfaces";
import { loadShareDialog } from "@/lib/lazy-overlay";

import type { ShareDialogProps } from "./share-dialog-impl";

export type { ShareDialogProps };

// Loads on demand. Once loaded it stays mounted while closed, so later opens
// behave like a statically imported dialog.
export function ShareDialog(props: ShareDialogProps) {
  const mod = useFeatureModule(loadShareDialog, props.open);
  if (!mod) return null;
  return <mod.ShareDialog {...props} />;
}
