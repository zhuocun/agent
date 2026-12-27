"use client";

import type { ComponentProps } from "react";

import { ByokForm } from "@/components/chat/byok-form";
import { GlassSeam } from "@/lib/glass-seam";

export function ByokFormMount(props: ComponentProps<typeof ByokForm>) {
  return <GlassSeam surface="byok-form" Current={ByokForm} props={props} />;
}
