"use client";

import { ByokForm } from "@/components/chat/byok-form";
import type { ComponentProps } from "react";

export function ByokFormGlass(props: ComponentProps<typeof ByokForm>) {
  return (
    <>
      <span hidden data-glass-mount="byok-form-glass" />
      <ByokForm {...props} />
    </>
  );
}
