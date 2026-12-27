"use client";

import type { ComponentType } from "react";

import { SettingsDialog } from "@/components/chat/lazy-chat-surfaces";
import type { SettingsDialogProps } from "@/components/chat/settings-dialog";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";

export type SettingsAccountSettingsProps = SettingsDialogProps;

export function SettingsAccountSettings(props: SettingsAccountSettingsProps) {
  const Glass = (useGlassArea("settings-dialog") as ComponentType<
        SettingsAccountSettingsProps & { current: typeof SettingsDialog }
      > | null);

  if (Glass && props.open) {
    const View = Glass;
    return <View current={SettingsDialog} {...props} />;
  }
  return <SettingsDialog {...props} />;
}
