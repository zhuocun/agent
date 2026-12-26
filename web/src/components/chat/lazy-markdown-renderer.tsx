"use client";

import { useEffect, useState } from "react";

import {
  loadMarkdownRenderer,
  loadModule,
  peekModule,
  requestMarkdownRenderer,
  subscribeLazyModules,
} from "@/lib/lazy-overlay";
import { cn } from "@/lib/utils";
import type { SourceItem } from "@/lib/types";

type MarkdownRendererProps = {
  children: string;
  className?: string;
  sources?: SourceItem[];
  onCitationClick?: (id: number) => void;
};

type MarkdownModule = Awaited<ReturnType<typeof loadMarkdownRenderer>>;

export function preloadMarkdownRenderer(): Promise<MarkdownModule> {
  requestMarkdownRenderer();
  return loadModule(loadMarkdownRenderer);
}

export function MarkdownRenderer(props: MarkdownRendererProps) {
  const [mod, setMod] = useState<MarkdownModule | null>(() =>
    peekModule(loadMarkdownRenderer),
  );

  useEffect(() => {
    requestMarkdownRenderer();
    if (mod) return;
    let cancelled = false;
    void loadModule(loadMarkdownRenderer)
      .then((next) => {
        if (!cancelled) setMod(next);
      })
      .catch(() => {
        // A later message or idle preload retries the renderer.
      });
    const unsubscribe = subscribeLazyModules(() => {
      const next = peekModule(loadMarkdownRenderer);
      if (next) setMod(next);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [mod]);

  if (!mod) {
    // Keep the answer slot in the layout without flashing markdown source.
    // Line count is a coarse stand-in for the loaded renderer so a reopen
    // does not collapse the bubble and then jump when Streamdown arrives.
    const pendingLines = Math.max(1, props.children.split("\n").length);
    return (
      <div
        className={cn("chat-md", props.className)}
        data-markdown-pending=""
        aria-busy="true"
        style={{ minHeight: `${pendingLines * 1.5}em` }}
      />
    );
  }

  const Renderer = mod.MarkdownRenderer;
  return <Renderer {...props} />;
}
