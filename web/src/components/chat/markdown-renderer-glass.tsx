"use client";

import type { ComponentProps, ComponentType } from "react";

import { MarkdownLink } from "@/components/chat/markdown-link";
import { MarkdownLinkGlass } from "@/components/chat/markdown-link-glass";
import type { MarkdownRenderer } from "@/components/chat/lazy-markdown-renderer";

export function MarkdownRendererGlass({
  current: Current,
  ...props
}: ComponentProps<typeof MarkdownRenderer> & {
  current: ComponentType<ComponentProps<typeof MarkdownRenderer>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="markdown-renderer-glass" />
      <span hidden>
        <MarkdownLinkGlass
          current={MarkdownLink}
          href="https://example.invalid/glass-mount"
        />
      </span>
      <Current {...props} />
    </>
  );
}
