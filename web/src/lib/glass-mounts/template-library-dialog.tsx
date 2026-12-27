"use client";

import type { ComponentProps } from "react";

import { TemplateLibraryBody } from "@/components/chat/template-library-dialog";
import { GlassSeam } from "@/lib/glass-seam";

export function TemplateLibraryBodyMount(
  props: ComponentProps<typeof TemplateLibraryBody>,
) {
  return (
    <GlassSeam
      surface="template-library-dialog"
      Current={TemplateLibraryBody}
      props={props}
    />
  );
}
