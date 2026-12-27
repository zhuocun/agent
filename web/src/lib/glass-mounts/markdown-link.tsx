"use client";

import type { ComponentProps } from "react";

import { MarkdownLink } from "@/components/chat/markdown-link";
import { GlassSeam } from "@/lib/glass-seam";

export function MarkdownLinkMount(props: ComponentProps<typeof MarkdownLink>) {
  return (
    <GlassSeam surface="markdown-link" Current={MarkdownLink} props={props} />
  );
}
