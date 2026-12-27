"use client";

import { useEffect, useState, type ComponentType } from "react";

import { SettingsDialog } from "@/components/chat/lazy-chat-surfaces";
import type { SettingsDialogProps } from "@/components/chat/settings-dialog";
import { useGlassAttr } from "@/lib/use-glass-attr";

export type SettingsAccountSettingsProps = SettingsDialogProps;

export function SettingsAccountSettings(props: SettingsAccountSettingsProps) {
  const glass = useGlassAttr();
  const [Glass, setGlass] =
    useState<ComponentType<SettingsAccountSettingsProps> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/settings-dialog-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.SettingsDialogGlass);
      })
      .catch(() => {
        // Keep the current settings dialog when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass && props.open) {
    const View = Glass;
    return <View {...props} />;
  }
  return <SettingsDialog {...props} />;
}
