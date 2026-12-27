"use client";

import type { ComponentProps } from "react";

import { ShareDialog } from "@/components/chat/share-dialog";
import { GlassSeam } from "@/lib/glass-seam";

export function ShareDialogMount(props: ComponentProps<typeof ShareDialog>) {
  return <GlassSeam surface="share-dialog" Current={ShareDialog} props={props} />;
}
