"use client";

import { MarkdownLink } from "@/components/chat/markdown-link";
import type { ComponentProps } from "react";

export function MarkdownLinkGlass(props: ComponentProps<typeof MarkdownLink>) {
  return (
    <>
      <span hidden data-glass-mount="markdown-link-glass" />
      <MarkdownLink {...props} />
    </>
  );
}
