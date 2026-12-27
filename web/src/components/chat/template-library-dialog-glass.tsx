"use client";

import { TemplateLibraryBody } from "@/components/chat/template-library-dialog";
import type { ComponentProps } from "react";

export function TemplateLibraryBodyGlass(props: ComponentProps<typeof TemplateLibraryBody>) {
  return <TemplateLibraryBody {...props} />;
}
