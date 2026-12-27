"use client";

import { TierPicker } from "@/components/chat/tier-picker";
import type { ComponentProps } from "react";

export function TierPickerGlass(props: ComponentProps<typeof TierPicker>) {
  return <TierPicker {...props} />;
}
