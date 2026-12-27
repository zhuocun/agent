"use client";

import type { ComponentProps, ComponentType } from "react";

import { ActivityBodyGlass } from "@/components/chat/activity-dialog-glass";
import { ByokFormGlass } from "@/components/chat/byok-form-glass";
import { MemoryBodyGlass } from "@/components/chat/memory-dialog-glass";
import { ModelDirectoryBodyGlass } from "@/components/chat/model-directory-dialog-glass";
import type { SettingsDialog } from "@/components/chat/settings-dialog";
import { ShortcutsBodyGlass } from "@/components/chat/shortcuts-dialog-glass";
import { SpendAnalyticsPanelGlass } from "@/components/chat/spend-analytics-panel-glass";
import { TemplateLibraryBodyGlass } from "@/components/chat/template-library-dialog-glass";
import { ThemeToggleGlass } from "@/components/chat/theme-toggle-glass";
import { TierPickerGlass } from "@/components/chat/tier-picker-glass";
import { UsageMeterGlass } from "@/components/chat/usage-meter-glass";

export function SettingsDialogGlass({
  current: Current,
  ...props
}: ComponentProps<typeof SettingsDialog> & {
  current: ComponentType<ComponentProps<typeof SettingsDialog>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="settings-dialog-glass" />
      <Current
        {...props}
        UsageMeterComponent={UsageMeterGlass}
        SpendAnalyticsPanelComponent={SpendAnalyticsPanelGlass}
        ByokFormComponent={ByokFormGlass}
        ThemeToggleComponent={ThemeToggleGlass}
        MemoryBodyComponent={MemoryBodyGlass}
        TemplateLibraryBodyComponent={TemplateLibraryBodyGlass}
        ModelDirectoryBodyComponent={ModelDirectoryBodyGlass}
        ShortcutsBodyComponent={ShortcutsBodyGlass}
        ActivityBodyComponent={ActivityBodyGlass}
        TierPickerComponent={TierPickerGlass}
      />
    </>
  );
}
