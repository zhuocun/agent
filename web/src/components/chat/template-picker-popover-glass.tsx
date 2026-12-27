"use client";

import type { ComponentProps, ComponentType } from "react";

import type { TemplatePickerPopover } from "@/components/chat/template-picker-popover";

export function TemplatePickerPopoverGlass({
  current: Current,
  ...props
}: ComponentProps<typeof TemplatePickerPopover> & {
  current: ComponentType<ComponentProps<typeof TemplatePickerPopover>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="template-picker-popover-glass" />
      <Current {...props} />
    </>
  );
}
