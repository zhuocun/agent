"use client";

import { SettingsDialog } from "@/components/chat/settings-dialog";
import type { ComponentProps } from "react";

export function SettingsDialogGlass(props: ComponentProps<typeof SettingsDialog>) {
  return <SettingsDialog {...props} />;
}
