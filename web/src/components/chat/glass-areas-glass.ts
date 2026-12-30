import { publishGlassArea } from "@/lib/glass-published-areas";
import { whenNoPress } from "@/lib/when-no-press";

function publishLoadedArea(
  key: string,
  load: () => Promise<unknown>,
  pick: (mod: unknown) => unknown,
  onFail?: () => void,
): Promise<void> {
  return load()
    .then(async (mod) => {
      // An area can restyle the page around a pressed control and move it from
      // under the pointer, which drops the click.
      await new Promise<void>((resolve) => whenNoPress(resolve));
      publishGlassArea(key, pick(mod));
    })
    .catch(() => {
      // Keep the current component when this glass file fails to load.
      onFail?.();
    });
}

export function publishGlassAreas(): Promise<void> {
  return Promise.all([
    publishLoadedArea(
      "sidebar",
      () => import("@/components/chat/sidebar-glass"),
      (mod) => (mod as { SidebarGlass: unknown }).SidebarGlass,
      // The phone's chat list stops waiting for it.
      () => publishGlassArea("sidebar-failed", true),
    ),
    publishLoadedArea(
      "command-palette",
      () => import("@/components/chat/command-palette-glass"),
      (mod) => (mod as { CommandPaletteGlass: unknown }).CommandPaletteGlass,
    ),
    publishLoadedArea(
      "user-message",
      () => import("@/components/chat/user-message-glass"),
      (mod) => (mod as { UserMessageGlass: unknown }).UserMessageGlass,
    ),
    publishLoadedArea(
      "assistant-message",
      () => import("@/components/chat/assistant-message-glass"),
      (mod) => (mod as { AssistantMessageGlass: unknown }).AssistantMessageGlass,
    ),
    publishLoadedArea(
      "message-list",
      () => import("@/components/chat/message-list-glass"),
      (mod) => {
        const loaded = mod as {
          MessageListGlass: unknown;
          captureHeldScroll: () => void;
        };
        loaded.captureHeldScroll();
        return loaded.MessageListGlass;
      },
    ),
    publishLoadedArea(
      "welcome-screen",
      () => import("@/components/chat/welcome-screen-glass"),
      (mod) => (mod as { WelcomeScreenGlass: unknown }).WelcomeScreenGlass,
    ),
    publishLoadedArea(
      "typing-indicator",
      () => import("@/components/chat/typing-indicator-glass"),
      (mod) => (mod as { TypingIndicatorGlass: unknown }).TypingIndicatorGlass,
    ),
    publishLoadedArea(
      "model-mode-picker",
      () => import("@/components/chat/model-mode-picker-glass"),
      (mod) => (mod as { ModelModePickerGlass: unknown }).ModelModePickerGlass,
    ),
    publishLoadedArea(
      "composer",
      () => import("@/components/chat/composer-glass"),
      (mod) => {
        const loaded = mod as {
          ComposerGlass: unknown;
          composerGlassSkin: unknown;
        };
        publishGlassArea("composer-skin", loaded.composerGlassSkin);
        return loaded.ComposerGlass;
      },
    ),
    publishLoadedArea(
      "slash-commands",
      () => import("@/components/chat/slash-commands-popover-glass"),
      (mod) =>
        (mod as { SlashCommandsPopoverGlass: unknown }).SlashCommandsPopoverGlass,
    ),
    publishLoadedArea(
      "template-picker",
      () => import("@/components/chat/template-picker-popover-glass"),
      (mod) =>
        (mod as { TemplatePickerPopoverGlass: unknown })
          .TemplatePickerPopoverGlass,
    ),
    publishLoadedArea(
      "settings-dialog",
      () => import("@/components/chat/settings-dialog-glass"),
      (mod) => (mod as { SettingsDialogGlass: unknown }).SettingsDialogGlass,
    ),
    publishLoadedArea(
      "auth-dialog",
      () => import("@/components/chat/auth-dialog-glass"),
      (mod) => (mod as { AuthDialogGlass: unknown }).AuthDialogGlass,
    ),
    publishLoadedArea(
      "share-dialog",
      () => import("@/components/chat/share-dialog-glass"),
      (mod) => (mod as { ShareDialogGlass: unknown }).ShareDialogGlass,
    ),
    publishLoadedArea(
      "area-compare",
      () => import("@/components/chat/compare-view-glass"),
      (mod) => {
        const loaded = mod as {
          CompareViewGlass: unknown;
          ModelModePickerGlass: unknown;
        };
        // Compare carries the new picker. The old one would write to the chat.
        publishGlassArea("model-mode-picker", loaded.ModelModePickerGlass);
        return loaded.CompareViewGlass;
      },
    ),
    publishLoadedArea(
      "research-area",
      () => import("@/components/chat/research-area-glass"),
      (mod) => (mod as { ResearchAreaGlass: unknown }).ResearchAreaGlass,
    ),
  ]).then(() => {
    // Every area is now published or has failed. Tests wait on this before
    // they open a dialog, which keeps the version it opened in.
    document.documentElement.setAttribute("data-glass-areas", "");
  });
}
