"use client";

import { TemplatePickerPopover } from "@/components/chat/template-picker-popover";
import type { ComponentProps } from "react";

export function TemplatePickerPopoverGlass(props: ComponentProps<typeof TemplatePickerPopover>) {
  return (
    <>
      <span hidden data-glass-mount="template-picker-popover-glass" />
      <TemplatePickerPopover {...props} />
    </>
  );
}
