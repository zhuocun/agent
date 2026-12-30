import {
  laterGlassAreasNeeded,
  publishGlassArea,
} from "@/lib/glass-published-areas";
import { whenNoPress } from "@/lib/when-no-press";

const LATER_AREAS_LIMIT_MS = 15_000;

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
  const downloads: Promise<unknown>[] = [];
  const publishFirst = (
    ...[key, load, pick, onFail]: Parameters<typeof publishLoadedArea>
  ) => {
    const loading = load();
    downloads.push(loading.catch(() => {}));
    return publishLoadedArea(key, () => loading, pick, onFail);
  };
  // What the empty home screen shows, and what its composer can open.
  const firstScreen = Promise.all([
    publishFirst(
      "welcome-screen",
      () => import("@/components/chat/welcome-screen-glass"),
      (mod) => (mod as { WelcomeScreenGlass: unknown }).WelcomeScreenGlass,
    ),
    publishFirst(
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
    publishFirst(
      "model-mode-picker",
      () => import("@/components/chat/model-mode-picker-glass"),
      (mod) => (mod as { ModelModePickerGlass: unknown }).ModelModePickerGlass,
    ),
    publishFirst(
      "slash-commands",
      () => import("@/components/chat/slash-commands-popover-glass"),
      (mod) =>
        (mod as { SlashCommandsPopoverGlass: unknown }).SlashCommandsPopoverGlass,
    ),
    publishFirst(
      "template-picker",
      () => import("@/components/chat/template-picker-popover-glass"),
      (mod) =>
        (mod as { TemplatePickerPopoverGlass: unknown })
          .TemplatePickerPopoverGlass,
    ),
    publishFirst(
      "sidebar",
      () => import("@/components/chat/sidebar-glass"),
      (mod) => (mod as { SidebarGlass: unknown }).SidebarGlass,
      // The phone's chat list stops waiting for it.
      () => publishGlassArea("sidebar-failed", true),
    ),
  ]);
  const later = () => Promise.all([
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
      "typing-indicator",
      () => import("@/components/chat/typing-indicator-glass"),
      (mod) => (mod as { TypingIndicatorGlass: unknown }).TypingIndicatorGlass,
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
  ]);
  // The rest download once the first screen's have, so they do not share the
  // line with it. They go sooner if the person needs one, and no later than the
  // limit if a first screen file never answers.
  const turn = Promise.race([
    Promise.all(downloads),
    laterGlassAreasNeeded,
    new Promise((resolve) => setTimeout(resolve, LATER_AREAS_LIMIT_MS)),
  ]);
  return Promise.all([firstScreen, turn.then(later)]).then(() => {
    // Every area is now published or has failed. Tests wait on this before
    // they open a dialog, which keeps the version it opened in.
    document.documentElement.setAttribute("data-glass-areas", "");
  });
}
