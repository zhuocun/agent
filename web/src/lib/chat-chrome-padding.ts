import type { CSSProperties } from "react";

/**
 * Top chrome padding for surfaces that scroll beneath the floating header
 * (and optional status banners). Keeps the magic rem offsets in one place so
 * header/banner height tweaks don't require hunting literals across files.
 *
 * Split into a static class + dynamic CSS variables because Tailwind v4's
 * scanner only extracts literal class strings — runtime-built
 * `pt-[...${x}rem]` names are invisible to it and silently produce no CSS.
 * `CHAT_CHROME_PAD_CLASS` is the literal (so the pt-/md:pt- utilities get
 * generated) and `topChromePaddingStyle` supplies the per-surface offsets via
 * the `--chat-chrome-pad-top(-md)` variables it references.
 */
export type ChatChromeSurface = "welcome" | "thread" | "compare";

const BASE_TOP_REM: Record<ChatChromeSurface, { mobile: number; desktop: number }> =
  {
    welcome: { mobile: 5.5, desktop: 7 },
    thread: { mobile: 4, desktop: 5.5 },
    compare: { mobile: 5.5, desktop: 7 },
  };

/** Each status pill (offline, degraded, or temporary) adds ~3rem to the top chrome. */
const BANNER_REM = 3;

export interface ChatChromeBannerOptions {
  isTemporary: boolean;
  statusBannerActive: boolean;
  offline?: boolean;
  usageLimit?: boolean;
}

function topChromeBannerRem(options: ChatChromeBannerOptions): number {
  const {
    isTemporary,
    statusBannerActive,
    offline = false,
    usageLimit = false,
  } = options;
  // Offline and degraded never share the slot: the degraded pill is hidden
  // while the client is offline. Temporary stacks with whichever of those
  // two is showing, so each visible pill contributes its own inset.
  // The usage-limit notice stacks with every other banner.
  return (
    (offline ? BANNER_REM : 0) +
    (!offline && statusBannerActive ? BANNER_REM : 0) +
    (isTemporary ? BANNER_REM : 0) +
    (usageLimit ? BANNER_REM : 0)
  );
}

/** Static class applied alongside `topChromePaddingStyle` on the same element. */
export const CHAT_CHROME_PAD_CLASS =
  "pt-[calc(env(safe-area-inset-top)+var(--chat-chrome-pad-top))] md:pt-[calc(env(safe-area-inset-top)+var(--chat-chrome-pad-top-md))]";

export function topChromePaddingStyle(
  surface: ChatChromeSurface,
  options: ChatChromeBannerOptions,
): CSSProperties {
  // Flag-on padding is applied in glass.css from data-glass and the visible
  // notices, so the server HTML and the first client render stay the same.
  const base = BASE_TOP_REM[surface];
  const bannerRem = topChromeBannerRem(options);
  return {
    "--chat-chrome-pad-top": `${base.mobile + bannerRem}rem`,
    "--chat-chrome-pad-top-md": `${base.desktop + bannerRem}rem`,
  } as CSSProperties;
}
