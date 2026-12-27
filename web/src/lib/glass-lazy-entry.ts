"use client";

import type { ComponentType } from "react";

import type { GlassSurface } from "@/lib/glass-seam";

export type { GlassSurface };

function asGlassComponent(component: unknown): ComponentType<Record<string, unknown>> {
  return component as ComponentType<Record<string, unknown>>;
}

async function loadAreaCss(
  area:
    | "chat-list"
    | "conversation"
    | "composer"
    | "research"
    | "settings"
    | "compare"
    | "full-pages",
): Promise<void> {
  switch (area) {
    case "chat-list":
      await import("@/styles/glass-chat-list.css");
      return;
    case "conversation":
      await import("@/styles/glass-conversation.css");
      return;
    case "composer":
      await import("@/styles/glass-composer.css");
      return;
    case "research":
      await import("@/styles/glass-research.css");
      return;
    case "settings":
      await import("@/styles/glass-settings.css");
      return;
    case "compare":
      await import("@/styles/glass-compare.css");
      return;
    case "full-pages":
      await import("@/styles/glass-full-pages.css");
      return;
    default: {
      const exhaustive: never = area;
      return exhaustive;
    }
  }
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
    case "sidebar":
      await loadAreaCss("chat-list");
      return asGlassComponent(
        (await import("@/components/chat/sidebar-glass")).SidebarGlass,
      );
    case "command-palette":
      await loadAreaCss("chat-list");
      return asGlassComponent(
        (await import("@/components/chat/command-palette-glass"))
          .CommandPaletteGlass,
      );
    case "message-list":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/message-list-glass")).MessageListGlass,
      );
    case "assistant-message":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/assistant-message-glass"))
          .AssistantMessageGlass,
      );
    case "user-message":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/user-message-glass")).UserMessageGlass,
      );
    case "message-actions":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/message-actions-glass"))
          .MessageActionsGlass,
      );
    case "markdown-renderer":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/markdown-renderer-glass"))
          .MarkdownRendererGlass,
      );
    case "attribution-row":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/attribution-row-glass"))
          .AttributionRowGlass,
      );
    case "reasoning-panel":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/reasoning-panel-glass"))
          .ReasoningPanelGlass,
      );
    case "follow-up-chips":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/follow-up-chips-glass"))
          .FollowUpChipsGlass,
      );
    case "markdown-link":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/markdown-link-glass")).MarkdownLinkGlass,
      );
    case "typing-indicator":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/typing-indicator-glass"))
          .TypingIndicatorGlass,
      );
    case "ungrounded-marker":
      await loadAreaCss("conversation");
      return asGlassComponent(
        (await import("@/components/chat/ungrounded-marker-glass"))
          .UngroundedMarkerGlass,
      );
    case "composer":
      await loadAreaCss("composer");
      return asGlassComponent(
        (await import("@/components/chat/composer-glass")).ComposerGlass,
      );
    case "model-mode-picker":
      await loadAreaCss("composer");
      return asGlassComponent(
        (await import("@/components/chat/model-mode-picker-glass"))
          .ModelModePickerGlass,
      );
    case "tier-picker":
      await loadAreaCss("composer");
      return asGlassComponent(
        (await import("@/components/chat/tier-picker-glass")).TierPickerGlass,
      );
    case "slash-commands-popover":
      await loadAreaCss("composer");
      return asGlassComponent(
        (await import("@/components/chat/slash-commands-popover-glass"))
          .SlashCommandsPopoverGlass,
      );
    case "template-picker-popover":
      await loadAreaCss("composer");
      return asGlassComponent(
        (await import("@/components/chat/template-picker-popover-glass"))
          .TemplatePickerPopoverGlass,
      );
    case "welcome-screen":
      await loadAreaCss("composer");
      return asGlassComponent(
        (await import("@/components/chat/welcome-screen-glass")).WelcomeScreenGlass,
      );
    case "ai-disclosure":
      await loadAreaCss("composer");
      return asGlassComponent(
        (await import("@/components/chat/ai-disclosure-glass")).AiDisclosureGlass,
      );
    case "agentic-assistant-parts":
      await loadAreaCss("research");
      return asGlassComponent(
        (await import("@/components/chat/agentic-assistant-parts-glass"))
          .AgenticAssistantPartsGlass,
      );
    case "subagent-panel":
      await loadAreaCss("research");
      return asGlassComponent(
        (await import("@/components/chat/subagent-panel-glass")).SubagentPanelGlass,
      );
    case "tool-part":
      await loadAreaCss("research");
      return asGlassComponent(
        (await import("@/components/chat/tool-part-glass")).ToolPartViewGlass,
      );
    case "tool-group-panel":
      await loadAreaCss("research");
      return asGlassComponent(
        (await import("@/components/chat/tool-group-panel-glass"))
          .ToolGroupPanelGlass,
      );
    case "web-search-panel":
      await loadAreaCss("research");
      return asGlassComponent(
        (await import("@/components/chat/web-search-panel-glass"))
          .WebSearchPanelGlass,
      );
    case "sources-panel":
      await loadAreaCss("research");
      return asGlassComponent(
        (await import("@/components/chat/sources-panel-glass")).SourcesPanelGlass,
      );
    case "settings-dialog":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/settings-dialog-glass"))
          .SettingsDialogGlass,
      );
    case "auth-dialog":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/auth-dialog-glass")).AuthDialogGlass,
      );
    case "share-dialog":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/share-dialog-glass")).ShareDialogGlass,
      );
    case "memory-dialog":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/memory-dialog-glass")).MemoryBodyGlass,
      );
    case "spend-analytics-panel":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/spend-analytics-panel-glass"))
          .SpendAnalyticsPanelGlass,
      );
    case "usage-meter":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/usage-meter-glass")).UsageMeterGlass,
      );
    case "byok-form":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/byok-form-glass")).ByokFormGlass,
      );
    case "shortcuts-dialog":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/shortcuts-dialog-glass"))
          .ShortcutsBodyGlass,
      );
    case "key-caps":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/key-caps-glass")).KeyCapsGlass,
      );
    case "activity-dialog":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/activity-dialog-glass")).ActivityBodyGlass,
      );
    case "template-library-dialog":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/template-library-dialog-glass"))
          .TemplateLibraryBodyGlass,
      );
    case "model-directory-dialog":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/model-directory-dialog-glass"))
          .ModelDirectoryBodyGlass,
      );
    case "theme-toggle":
      await loadAreaCss("settings");
      return asGlassComponent(
        (await import("@/components/chat/theme-toggle-glass")).ThemeToggleGlass,
      );
    case "compare-view":
      await loadAreaCss("compare");
      return asGlassComponent(
        (await import("@/components/chat/compare-view-glass")).CompareViewGlass,
      );
    case "compare-column":
      await loadAreaCss("compare");
      return asGlassComponent(
        (await import("@/components/chat/compare-column-glass")).CompareColumnGlass,
      );
    case "public-conversation-view":
      await loadAreaCss("full-pages");
      return asGlassComponent(
        (await import("@/components/share/public-conversation-view-glass"))
          .PublicConversationViewGlass,
      );
    case "public-attribution-row":
      await loadAreaCss("full-pages");
      return asGlassComponent(
        (await import("@/components/share/public-attribution-row-glass"))
          .PublicAttributionRowGlass,
      );
    case "platform-status-view":
      await loadAreaCss("full-pages");
      return asGlassComponent(
        (await import("@/components/status/platform-status-view-glass"))
          .PlatformStatusViewGlass,
      );
    case "not-found":
      await loadAreaCss("full-pages");
      return asGlassComponent(
        (await import("@/components/status/not-found-glass")).NotFoundGlass,
      );
    case "research-area":
      await loadAreaCss("research");
      return asGlassComponent(
        (await import("@/components/chat/research-area-glass")).ResearchAreaGlass,
      );
    default: {
      const exhaustive: never = surface;
      return exhaustive;
    }
  }
}
