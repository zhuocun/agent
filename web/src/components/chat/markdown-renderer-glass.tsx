"use client";

import { MarkdownRenderer } from "@/components/chat/markdown-renderer";
import type { ComponentProps } from "react";

export function MarkdownRendererGlass(props: ComponentProps<typeof MarkdownRenderer>) {
  return <MarkdownRenderer {...props} />;
}
