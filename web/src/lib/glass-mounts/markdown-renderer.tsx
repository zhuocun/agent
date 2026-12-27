"use client";

import type { ComponentProps } from "react";

import { MarkdownRenderer as LazyMarkdownRenderer } from "@/components/chat/lazy-markdown-renderer";
import { GlassSeam } from "@/lib/glass-seam";

export function MarkdownRendererMount(
  props: ComponentProps<typeof LazyMarkdownRenderer>,
) {
  return (
    <GlassSeam
      surface="markdown-renderer"
      Current={LazyMarkdownRenderer}
      props={props}
    />
  );
}
