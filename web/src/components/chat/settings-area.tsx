"use client";

import type { ComponentType } from "react";

import { SettingsDialog } from "@/components/chat/lazy-chat-surfaces";
import type { SettingsDialogProps } from "@/components/chat/settings-dialog";
import {
  useGlassDialog,
} from "@/lib/glass-published-areas";

export type SettingsAccountSettingsProps = SettingsDialogProps;

export function SettingsAccountSettings(props: SettingsAccountSettingsProps) {
  const Glass = (useGlassDialog("settings-dialog", props.open) as ComponentType<
        SettingsAccountSettingsProps & { current: typeof SettingsDialog }
      > | null);

  if (Glass) {
    const View = Glass;
    return <View current={SettingsDialog} {...props} />;
  }
  return <SettingsDialog {...props} />;
}
