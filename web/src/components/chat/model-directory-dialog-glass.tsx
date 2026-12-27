"use client";

import { ModelDirectoryBody } from "@/components/chat/model-directory-dialog";
import type { ComponentProps } from "react";

export function ModelDirectoryBodyGlass(props: ComponentProps<typeof ModelDirectoryBody>) {
  return (
    <>
      <span hidden data-glass-mount="model-directory-dialog-glass" />
      <ModelDirectoryBody {...props} />
    </>
  );
}
