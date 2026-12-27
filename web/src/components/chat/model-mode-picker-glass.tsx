"use client";

import { ModelModePicker } from "@/components/chat/model-mode-picker";
import type { ComponentProps } from "react";

export function ModelModePickerGlass(props: ComponentProps<typeof ModelModePicker>) {
  return <ModelModePicker {...props} />;
}
