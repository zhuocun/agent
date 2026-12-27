"use client";

import type { ComponentProps } from "react";

import { ModelDirectoryBody } from "@/components/chat/model-directory-dialog";
import { GlassSeam } from "@/lib/glass-seam";

export function ModelDirectoryBodyMount(
  props: ComponentProps<typeof ModelDirectoryBody>,
) {
  return (
    <GlassSeam
      surface="model-directory-dialog"
      Current={ModelDirectoryBody}
      props={props}
    />
  );
}
