"use client";

import { MarkdownLinkGlass } from "@/components/chat/markdown-link-glass";
import { MarkdownRenderer } from "@/components/chat/markdown-renderer";
import type { ComponentProps } from "react";

export function MarkdownRendererGlass(
  props: ComponentProps<typeof MarkdownRenderer>,
) {
  return (
    <>
      <span hidden data-glass-mount="markdown-renderer-glass" />
      <span hidden>
        <MarkdownLinkGlass href="https://example.invalid/glass-mount" />
      </span>
      <MarkdownRenderer {...props} LinkComponent={MarkdownLinkGlass} />
    </>
  );
}
