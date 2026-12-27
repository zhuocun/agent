"use client";

import { useEffect, useState, type ComponentType } from "react";

import {
  ModelModePicker,
  type ModelModePickerProps,
} from "@/components/chat/model-mode-picker";
import { useGlassAttr } from "@/lib/use-glass-attr";

export type ModelPickerAreaProps = ModelModePickerProps;

export function ModelPickerArea(props: ModelPickerAreaProps) {
  const glass = useGlassAttr();
  const [Glass, setGlass] =
    useState<ComponentType<ModelPickerAreaProps> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/components/chat/model-mode-picker-glass")
      .then((mod) => {
        if (!cancelled) setGlass(() => mod.ModelModePickerGlass);
      })
      .catch(() => {
        // Keep the current model picker when the glass chunk fails.
      });
    return () => {
      cancelled = true;
    };
  }, [glass]);

  if (glass && Glass) {
    const View = Glass;
    return <View {...props} />;
  }
  return <ModelModePicker {...props} />;
}
