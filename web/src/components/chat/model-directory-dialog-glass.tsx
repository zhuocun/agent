"use client";

import { ModelDirectoryBody } from "@/components/chat/model-directory-dialog";
import type { ComponentProps } from "react";

export function ModelDirectoryBodyGlass(props: ComponentProps<typeof ModelDirectoryBody>) {
  return <ModelDirectoryBody {...props} />;
}
