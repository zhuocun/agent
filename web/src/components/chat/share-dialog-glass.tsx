"use client";

import { ShareDialog } from "@/components/chat/share-dialog";
import type { ComponentProps } from "react";

export function ShareDialogGlass(props: ComponentProps<typeof ShareDialog>) {
  return <ShareDialog {...props} />;
}
