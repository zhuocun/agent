"use client";

import { useRef, type ReactNode, type RefObject } from "react";

import {
  ClipboardCopy,
  Download,
  FileText,
  Ghost,
  Menu,
  MoreHorizontal,
  Printer,
  Search,
  Share,
  SquarePen,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { KeyCaps } from "@/components/chat/key-caps";
import { GlassSeam } from "@/lib/glass-seam";
import { haptic } from "@/lib/use-haptic";
import { cn } from "@/lib/utils";
import type { ShortcutKeys } from "@/lib/use-keyboard-shortcuts";

export interface AppHeaderProps {
  onNewChat?: () => void;
  // Opens the command palette through the same path as the Cmd/Ctrl+K
  // shortcut — the visible trigger for users who don't know (or can't use)
  // the keystroke. Rendered as a search segment in the trailing pill.
  onOpenCommandPalette?: () => void;
  // The palette's EFFECTIVE keystroke (default or user remap), rendered as a
  // desktop-only key-cap hint beside the search glyph so the affordance also
  // teaches the shortcut.
  paletteShortcut?: ShortcutKeys;
  onOpenMobileNav?: () => void;
  onOpenSidebar?: () => void;
  onToggleTemporary?: () => void;
  onToggleCompare?: () => void;
  onCopyConversation?: () => void;
  canCopyConversation?: boolean;
  onDownloadConversation?: () => void;
  canDownloadConversation?: boolean;
  // Export the active conversation as a PDF (browser print dialog → Save as
  // PDF) or as a Word (.docx) download. Gated by the same content check as the
  // Markdown download.
  onPrintConversation?: () => void;
  onDownloadDocx?: () => void;
  onShareConversation?: () => void;
  // Sharing is only offered for a real, persisted (non-temporary) conversation
  // — the BE 404s on temporary chats and there's nothing to share before the
  // first turn lands a row.
  canShareConversation?: boolean;
  isTemporary?: boolean;
  // No messages and none on the way.
  emptyChat?: boolean;
  sidebarOpen?: boolean;
  // Decorative centered slot between the left/right control groups — used by
  // the welcome state for the serif wordmark. Absolutely positioned so it
  // never shifts the control groups, and pointer-events-none so taps fall
  // through; pass non-interactive content only.
  centerSlot?: ReactNode;
  compareSlot?: ReactNode;
}

// Dark theme swaps the chrome's glass fill up one tier (regular → strong) by
// re-pointing the token the `glass-regular` utility reads. Over the welcome
// hero gradient (and any colored content scrolling under the chrome) the
// 0.74-alpha regular fill lets the brand wash tint the circle and erode icon
// contrast; the strong fill is the darker scrim that keeps the glyphs reading.
// Token-to-token only — no literal color — and the reduced-transparency /
// forced-colors fallbacks bypass the var, so they're unaffected.
const FLOAT_SCRIM_DARK = "dark:[--glass-regular-bg:var(--glass-strong-bg)]";

const FLOAT_BUTTON = cn(
  "glass-regular size-[45px] rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground aria-expanded:bg-transparent",
  FLOAT_SCRIM_DARK,
);

// The touch-only hamburger is the same material as every other float control —
// `glass-regular` already carries the rim, hairline, and ambient/key shadow, so
// the leading nav button and the trailing overflow pill read as one material
// over the welcome gradient. Earlier this button doubled up a `shadow-sm
// ring-1` and a stronger `text-foreground/80`, making it visibly heavier than
// the muted `…` pill sitting beside it. Unified to the shared float chrome,
// just gated `md:hidden` so the persistent rail owns nav at desktop widths.
const FLOAT_BUTTON_TOUCH = cn(FLOAT_BUTTON, "md:hidden");

const PILL_HALF =
  "inline-flex h-[45px] w-[54px] select-none items-center justify-center rounded-full text-muted-foreground [@media(hover:none)]:mx-0.5 outline-none transition-[transform,background-color,color] duration-100 ease-ios-spring touch-manipulation hover:text-foreground hover:bg-foreground/5 focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none active:not-aria-[haspopup]:scale-[0.97] motion-reduce:transition-none motion-reduce:active:not-aria-[haspopup]:scale-100";

// The flagged header arrives in its own chunk and replaces the current one,
// which unmounts an open Chat menu. This ref carries that open state across.
export type AppHeaderImplProps = AppHeaderProps & {
  menuOpenRef?: RefObject<boolean>;
  // Focus is on the Chat menu button, which the swap removes.
  menuFocusRef?: RefObject<boolean>;
};

export function AppHeader(props: AppHeaderProps) {
  const menuOpenRef = useRef(false);
  const menuFocusRef = useRef(false);
  return (
    <GlassSeam<AppHeaderImplProps>
      surface="header"
      Current={AppHeaderCurrent}
      props={{ ...props, menuOpenRef, menuFocusRef }}
    />
  );
}

function AppHeaderCurrent({
  onNewChat,
  onOpenCommandPalette,
  paletteShortcut,
  onOpenMobileNav,
  onOpenSidebar,
  onToggleTemporary,
  onCopyConversation,
  canCopyConversation,
  onDownloadConversation,
  canDownloadConversation,
  onPrintConversation,
  onDownloadDocx,
  onShareConversation,
  canShareConversation,
  isTemporary,
  sidebarOpen,
  centerSlot,
  menuOpenRef,
  menuFocusRef,
}: AppHeaderImplProps) {
  return (
    <header
      aria-label="Chat toolbar"
      className="relative flex h-[52px] shrink-0 items-center gap-2 pl-[max(env(safe-area-inset-left),1.25rem)] pr-[max(env(safe-area-inset-right),1.25rem)] sm:pl-[max(env(safe-area-inset-left),1.5rem)] sm:pr-[max(env(safe-area-inset-right),1.5rem)] md:h-16">
      {centerSlot ? (
        // Below 360 px the trailing pill reaches past the centre line, so the
        // decorative slot would sit under it; drop it there rather than
        // shrink the 44 px controls.
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 select-none max-[359.98px]:hidden">
          {centerSlot}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 items-center justify-start gap-2">
        <Button
          type="button"
          variant="ghost"
          size="bare"
          aria-label="Open sidebar"
          // Drawer open-by-tap buzzes to match the edge-swipe open path;
          // feature-detected + no-op on iOS.
          onClick={() => {
            haptic("selection");
            onOpenMobileNav?.();
          }}
          className={cn(FLOAT_BUTTON_TOUCH)}
        >
          <Menu className="size-[18px]" strokeWidth={2.25} />
        </Button>
        {!sidebarOpen ? (
          <Button
            type="button"
            variant="ghost"
            size="bare"
            aria-label="Open sidebar"
            onClick={onOpenSidebar}
            className={cn("hidden md:inline-flex", FLOAT_BUTTON)}
          >
            <Menu className="size-[18px]" strokeWidth={2.25} />
          </Button>
        ) : null}
        {/* The model/mode picker moved out of the header into the composer
            toolbar (Lovable-style) — see composer.tsx's `modelPicker` slot. */}
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-end">
        {/* Same dark scrim as the float buttons — the trailing pill floats on
            the identical gradient backdrop, so the materials must match. */}
        <div
          className={cn(
            "glass-regular inline-flex h-[45px] items-center rounded-full",
            FLOAT_SCRIM_DARK,
          )}
        >
          {onOpenCommandPalette ? (
            <>
              <Button
                variant="plain"
                size="bare"
                type="button"
                aria-label="Search and commands"
                onClick={onOpenCommandPalette}
                // Mobile: icon-only pill half (45px tall — clears the 44pt hit
                // floor). Desktop: widens to fit the key-cap hint so the
                // affordance doubles as shortcut education.
                className={cn(
                  PILL_HALF,
                  paletteShortcut && "md:w-auto md:gap-2 md:px-3.5",
                )}
              >
                <Search className="size-[18px]" strokeWidth={2.25} />
                {paletteShortcut ? (
                  <KeyCaps
                    shortcut={paletteShortcut}
                    className="hidden md:flex"
                  />
                ) : null}
              </Button>
              <span aria-hidden className="h-4 w-px bg-foreground/10" />
            </>
          ) : null}
          <Button
            variant="plain"
            size="bare"
            type="button"
            aria-label="New chat"
            onClick={onNewChat}
            // PILL_HALF carries `inline-flex`, so the responsive display
            // utilities MUST come after it — otherwise twMerge collapses the
            // display conflict to PILL_HALF's `inline-flex` and drops `hidden`,
            // leaking this desktop-only New chat button into the mobile
            // top-right corner (a redundant primary action in the worst
            // thumb-zone). Ordered last, `hidden md:inline-flex` wins the merge.
            className={cn(
              PILL_HALF,
              "hidden md:inline-flex",
              sidebarOpen && "md:hidden",
            )}
          >
            <SquarePen className="size-[18px]" strokeWidth={2.25} />
          </Button>
          <span
            aria-hidden
            className={cn(
              "hidden md:block h-4 w-px bg-foreground/10",
              sidebarOpen && "md:hidden",
            )}
          />
          <DropdownMenu
            onOpenChange={(open) => {
              if (menuOpenRef) menuOpenRef.current = open;
            }}
          >
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label="Chat menu"
                  className={cn(PILL_HALF)}
                  // React sends no blur for a removed button, so this stays
                  // true when the header is replaced under it.
                  onFocus={() => {
                    if (menuFocusRef) menuFocusRef.current = true;
                  }}
                  onBlur={() => {
                    if (menuFocusRef) menuFocusRef.current = false;
                  }}
                >
                  <MoreHorizontal className="size-[18px]" strokeWidth={2.25} />
                </button>
              }
            />
            <DropdownMenuContent
              align="end"
              sideOffset={8}
              className="min-w-56"
              // A press on a row is lost if the header is replaced under it.
              // Do not pop the menu back up then.
              onPointerDown={() => {
                if (menuOpenRef) menuOpenRef.current = false;
              }}
              onPointerUp={() => {
                if (menuOpenRef) menuOpenRef.current = true;
              }}
              onPointerCancel={() => {
                if (menuOpenRef) menuOpenRef.current = true;
              }}
            >
              {/* Toggling starts a fresh chat and mounts the temporary-chat
                  banner under the header, so the menu closes: left open it
                  covers the banner's "Turn off" button (axe target-size). */}
              <DropdownMenuCheckboxItem
                checked={isTemporary}
                closeOnClick
                onCheckedChange={onToggleTemporary}
                className="gap-2"
              >
                <Ghost className="size-4" aria-hidden />
                <span>Temporary chat</span>
              </DropdownMenuCheckboxItem>
              {onCopyConversation && canCopyConversation ? (
                <DropdownMenuItem
                  onClick={onCopyConversation}
                  className="gap-2"
                >
                  <ClipboardCopy className="size-4" aria-hidden />
                  <span>Copy conversation</span>
                </DropdownMenuItem>
              ) : null}
              {onDownloadConversation && canDownloadConversation ? (
                <DropdownMenuItem
                  onClick={onDownloadConversation}
                  className="gap-2"
                >
                  <Download className="size-4" aria-hidden />
                  <span>Download Markdown</span>
                </DropdownMenuItem>
              ) : null}
              {onDownloadDocx && canDownloadConversation ? (
                <DropdownMenuItem
                  onClick={onDownloadDocx}
                  className="gap-2"
                >
                  <FileText className="size-4" aria-hidden />
                  <span>Download Word (.docx)</span>
                </DropdownMenuItem>
              ) : null}
              {onPrintConversation && canDownloadConversation ? (
                <DropdownMenuItem
                  onClick={onPrintConversation}
                  className="gap-2"
                >
                  <Printer className="size-4" aria-hidden />
                  <span>Save as PDF</span>
                </DropdownMenuItem>
              ) : null}
              {onShareConversation && canShareConversation ? (
                <DropdownMenuItem
                  onClick={onShareConversation}
                  className="gap-2"
                >
                  <Share className="size-4" aria-hidden />
                  <span>Share chat</span>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
