"use client";

import {
  forwardRef,
  useEffect,
  useState,
  type ComponentType,
  type ForwardRefExoticComponent,
  type ReactNode,
  type Ref,
  type RefAttributes,
} from "react";

import { useGlassAttr } from "@/lib/use-glass-attr";

export type GlassSurface =
  | "shell"
  | "header"
  | "offline"
  | "temporary"
  | "degraded"
  | "usage"
  | "toast"
  | "sidebar"
  | "command-palette"
  | "message-list"
  | "assistant-message"
  | "user-message"
  | "message-actions"
  | "markdown-renderer"
  | "attribution-row"
  | "reasoning-panel"
  | "follow-up-chips"
  | "markdown-link"
  | "typing-indicator"
  | "ungrounded-marker"
  | "composer"
  | "model-mode-picker"
  | "tier-picker"
  | "slash-commands-popover"
  | "template-picker-popover"
  | "welcome-screen"
  | "ai-disclosure"
  | "agentic-assistant-parts"
  | "subagent-panel"
  | "tool-part"
  | "tool-group-panel"
  | "web-search-panel"
  | "sources-panel"
  | "settings-dialog"
  | "auth-dialog"
  | "share-dialog"
  | "memory-dialog"
  | "spend-analytics-panel"
  | "usage-meter"
  | "byok-form"
  | "shortcuts-dialog"
  | "key-caps"
  | "activity-dialog"
  | "template-library-dialog"
  | "model-directory-dialog"
  | "theme-toggle"
  | "compare-view"
  | "compare-column"
  | "public-conversation-view"
  | "public-attribution-row"
  | "platform-status-view"
  | "not-found"
  | "research-area";

export function GlassSeam<P extends object>({
  surface,
  Current,
  props,
}: {
  surface: GlassSurface;
  Current: ComponentType<P>;
  props: P;
}): ReactNode {
  const glass = useGlassAttr();
  const [Impl, setImpl] = useState<ComponentType<P> | null>(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/lib/glass-lazy-entry").then(async (mod) => {
      const comp = (await mod.loadGlassSurface(surface)) as ComponentType<P>;
      if (!cancelled) setImpl(() => comp);
    });
    return () => {
      cancelled = true;
    };
  }, [glass, surface]);

  if (glass && Impl) {
    const Glass = Impl;
    return <Glass {...props} />;
  }
  return <Current {...props} />;
}

export const GlassSeamRef = forwardRef(function GlassSeamRef<
  P extends object,
  H,
>(
  {
    surface,
    Current,
    props,
  }: {
    surface: GlassSurface;
    Current:
      | ComponentType<P>
      | ForwardRefExoticComponent<P & RefAttributes<H>>;
    props: P;
  },
  ref: Ref<H>,
) {
  const glass = useGlassAttr();
  const [Impl, setImpl] = useState<
    ComponentType<P & { ref?: Ref<H> }> | null
  >(null);

  useEffect(() => {
    if (!glass) return;
    let cancelled = false;
    void import("@/lib/glass-lazy-entry").then(async (mod) => {
      const comp = (await mod.loadGlassSurface(
        surface,
      )) as ComponentType<P & { ref?: Ref<H> }>;
      if (!cancelled) setImpl(() => comp);
    });
    return () => {
      cancelled = true;
    };
  }, [glass, surface]);

  if (glass && Impl) {
    const Glass = Impl;
    return <Glass {...props} ref={ref} />;
  }
  const CurrentImpl = Current as ComponentType<P & { ref?: Ref<H> }>;
  return <CurrentImpl {...props} ref={ref} />;
}) as <P extends object, H>(
  props: {
    surface: GlassSurface;
    Current:
      | ComponentType<P>
      | ForwardRefExoticComponent<P & RefAttributes<H>>;
    props: P;
  } & { ref?: Ref<H> },
) => ReactNode;
