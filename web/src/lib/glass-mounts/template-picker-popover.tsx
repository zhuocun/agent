"use client";

import type { ComponentProps } from "react";

import { TemplatePickerPopover } from "@/components/chat/template-picker-popover";
import { GlassSeam } from "@/lib/glass-seam";

export function TemplatePickerPopoverMount(
  props: ComponentProps<typeof TemplatePickerPopover>,
) {
  return (
    <GlassSeam
      surface="template-picker-popover"
      Current={TemplatePickerPopover}
      props={props}
    />
  );
}
