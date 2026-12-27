"use client";

import type { ComponentProps, ComponentType } from "react";

import type { MarkdownLink } from "@/components/chat/markdown-link";

export function MarkdownLinkGlass({
  current: Current,
  ...props
}: ComponentProps<typeof MarkdownLink> & {
  current: ComponentType<ComponentProps<typeof MarkdownLink>>;
}) {
  return (
    <>
      <span hidden data-glass-mount="markdown-link-glass" />
      <Current {...props} />
    </>
  );
}
