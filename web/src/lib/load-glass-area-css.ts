// Area CSS stays off the flag-off first load. The glass shell imports this
// module only after `data-glass` is on.
export async function loadGlassAreaCss(): Promise<void> {
  await Promise.all([
    import("@/styles/glass-chat-list.css"),
    import("@/styles/glass-conversation.css"),
    import("@/styles/glass-composer.css"),
    import("@/styles/glass-research.css"),
    import("@/styles/glass-settings.css"),
    import("@/styles/glass-compare.css"),
    import("@/styles/glass-full-pages.css"),
  ]);
}
