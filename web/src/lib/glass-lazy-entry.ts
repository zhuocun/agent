"use client";

import type { ComponentType } from "react";

import type { GlassSurface } from "@/lib/glass-seam";

export type { GlassSurface };

function asGlassComponent(component: unknown): ComponentType<Record<string, unknown>> {
  return component as ComponentType<Record<string, unknown>>;
}

export async function loadGlassSurface(
  surface: GlassSurface,
): Promise<ComponentType<Record<string, unknown>>> {
  switch (surface) {
    case "shell":
      return asGlassComponent(
        (await import("@/components/chat/app-shell-glass")).AppShellGlass,
      );
    case "header":
      return asGlassComponent(
        (await import("@/components/chat/app-header-glass")).AppHeaderGlass,
      );
    case "offline":
      return asGlassComponent(
        (await import("@/components/chat/offline-banner-glass")).OfflineBannerGlass,
      );
    case "temporary":
      return asGlassComponent(
        (await import("@/components/chat/temporary-chat-banner-glass"))
          .TemporaryChatBannerGlass,
      );
    case "degraded":
      return asGlassComponent(
        (await import("@/components/chat/degraded-status-banner-glass"))
          .DegradedStatusBannerGlass,
      );
    case "usage":
      return asGlassComponent(
        (await import("@/components/chat/usage-limit-banner-glass"))
          .UsageLimitBannerGlass,
      );
    case "toast":
      return asGlassComponent(
        (await import("@/components/ui/toast-glass")).ToasterGlass,
      );
    default: {
      const exhaustive: never = surface;
      return exhaustive;
    }
  }
}
