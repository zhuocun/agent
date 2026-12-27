"use client";

import type { ComponentProps } from "react";

import { SettingsDialog as LazySettingsDialog } from "@/components/chat/lazy-chat-surfaces";
import { GlassSeam } from "@/lib/glass-seam";

export function SettingsDialogMount(
  props: ComponentProps<typeof LazySettingsDialog>,
) {
  return (
    <GlassSeam
      surface="settings-dialog"
      Current={LazySettingsDialog}
      props={props}
    />
  );
}
