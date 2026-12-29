"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  ClipboardCopy,
  Columns2,
  Download,
  FileText,
  Ghost,
  ChevronLeft,
  MoreHorizontal,
  PanelLeft,
  X,
  Printer,
  Search,
  Share,
  SquarePen,
} from "lucide-react";

import type { AppHeaderImplProps } from "@/components/chat/app-header";
import { Glass } from "@/components/glass/glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import {
  MenuGlass,
  MenuGlassCheckboxItem,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import { readToolbarTitle, subscribeToolbarTitle } from "@/lib/glass-chrome";
import { useGlassShell } from "@/lib/glass-shell-context";
import { haptic } from "@/lib/use-haptic";
import { useLayout } from "@/lib/use-layout";

export function AppHeaderGlass({
  onNewChat,
  onOpenCommandPalette,
  onOpenMobileNav,
  onOpenSidebar,
  onToggleTemporary,
  onToggleCompare,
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
  title,
  compareSlot,
  emptyChat,
  menuOpenRef,
  menuFocusRef,
}: AppHeaderImplProps & { title?: string }) {
  const shell = useGlassShell();
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const temporaryRef = useRef<HTMLButtonElement>(null);
  // Reopen through the trigger, so the menu takes its normal open path. A wide
  // new chat has no menu, so focus goes to the button for its first row.
  useEffect(() => {
    const wasOpen = menuOpenRef?.current;
    if (!wasOpen && !menuFocusRef?.current) return;
    if (menuOpenRef) menuOpenRef.current = false;
    if (menuFocusRef) menuFocusRef.current = false;
    // Focus that has moved on, say to the composer, stays where it is.
    if (document.activeElement !== document.body) return;
    const trigger = menuTriggerRef.current;
    if (!trigger) temporaryRef.current?.focus();
    else if (wasOpen) trigger.click();
    else trigger.focus();
  }, [menuFocusRef, menuOpenRef]);
  const layout = useLayout({
    listOpen: sidebarOpen ?? true,
    listFloated: shell?.listFloated ?? false,
    detailsOpen: shell?.detailsOpen ?? false,
    compareOpen: shell?.compareOpen ?? false,
  });
  const phone = layout.mode === "phone";
  const listHidden = phone || layout.list === "hidden";
  const compareOpen = shell?.compareOpen ?? false;
  // Opening or closing Compare removes the button that did it. On the phone the
  // shell puts focus back.
  const compareWasOpenRef = useRef(compareOpen);
  useLayoutEffect(() => {
    if (compareWasOpenRef.current === compareOpen) return;
    compareWasOpenRef.current = compareOpen;
    if (phone) return;
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      document
        .querySelector<HTMLElement>(
          compareOpen
            ? '.g-toolbar [aria-label="Close Compare"]'
            : '.g-toolbar [aria-label="Compare models"], .g-toolbar [aria-label="Chat menu"]',
        )
        ?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [compareOpen, phone]);
  const observedTitle = useSyncExternalStore(
    subscribeToolbarTitle,
    readToolbarTitle,
    () => "",
  );
  const phoneCompare = phone && compareOpen;
  const notSaved = isTemporary && !emptyChat && !compareOpen;
  const liveTitle = compareOpen ? "Compare" : (title ?? observedTitle);

  // Wide and docked: the list already holds search and new chat, so the
  // prototype leaves the left plate empty.
  const leftCount = phoneCompare
    ? 1
    : !phone && !listHidden
      ? 0
      : (listHidden ? 1 : 0) + (onOpenCommandPalette ? 1 : 0) + (phone ? 0 : 1);
  // A new chat on a wide screen has nothing to put in a menu, so its two
  // actions stand in the bar.
  const newChatPair =
    !phone &&
    !compareOpen &&
    emptyChat &&
    onToggleTemporary &&
    onToggleCompare;
  const rightCount = phoneCompare
    ? 0
    : compareOpen && !phone
      ? 1
      : newChatPair
        ? 2
        : 1 +
        (phone ? 1 : 0) +
        (onShareConversation && canShareConversation && !phone ? 1 : 0);
  const plateGap = phone ? 4 : 6;
  const plate = (count: number) =>
    Math.max(1, count) * layout.controlSize + (count > 1 ? plateGap : 0);
  const titleLeft = phone
    ? leftCount
      ? 16 + plate(leftCount) + 14
      : 20
    : leftCount
      ? 16 + plate(leftCount) + 14
      : 22;
  // Phone Compare centres its title, so both sides leave the same room.
  const titleRight = phoneCompare
    ? titleLeft
    : phone
    ? rightCount
      ? 16 + plate(rightCount) + 14
      : 20
    : rightCount
      ? 16 + plate(rightCount) + 14
      : 20;

  return (
    <header aria-label="Chat toolbar" className="g-toolbar">
      {leftCount > 0 ? (
        <Glass
          level="control"
          radius={layout.controlSize / 2}
          className="g-tb-plate left"
          style={{ width: plate(leftCount) }}
        >
          {phoneCompare ? (
            <IconButtonGlass
              label="Back to chat"
              onClick={() => shell?.setCompareOpen(false)}
            >
              <ChevronLeft aria-hidden className="size-5" />
            </IconButtonGlass>
          ) : listHidden ? (
            <IconButtonGlass
              label="Open sidebar"
              onClick={() => {
                haptic("selection");
                if (phone) onOpenMobileNav?.();
                else if (sidebarOpen && shell) shell.floatList();
                else onOpenSidebar?.();
              }}
            >
              <PanelLeft aria-hidden className="size-5" />
            </IconButtonGlass>
          ) : null}
          {!phoneCompare && onOpenCommandPalette ? (
            <IconButtonGlass
              label="Search and commands"
              onClick={onOpenCommandPalette}
            >
              <Search aria-hidden className="size-5" />
            </IconButtonGlass>
          ) : null}
          {!phone ? (
            <IconButtonGlass label="New chat" onClick={onNewChat}>
              <SquarePen aria-hidden className="size-5" />
            </IconButtonGlass>
          ) : null}
        </Glass>
      ) : null}
      {compareOpen && !phone && compareSlot ? (
        // Spans the bar, so each model button can sit over its own column.
        // --g-compare-pl is where the left buttons end.
        <div
          className="g-compare-slot"
          style={{
            ["--ct" as string]: `${layout.controlSize}px`,
            ["--g-compare-pl" as string]: `${
              leftCount ? 16 + plate(leftCount) + 8 : 0
            }px`,
          }}
        >
          {compareSlot}
        </div>
      ) : null}
      {compareOpen && !phone ? (
        // The model buttons name the page on screen.
        <h1 className="g-page-title">{liveTitle}</h1>
      ) : (
        <div
          className="g-toolbar-title"
          style={{ left: titleLeft, right: titleRight }}
        >
          {liveTitle ? (
            <h1 className="g-toolbar-title-tx">{liveTitle}</h1>
          ) : null}
          {notSaved ? (
            <span className="g-toolbar-title-sub">Not saved</span>
          ) : null}
        </div>
      )}
      {rightCount > 0 ? (
      <Glass
        level="control"
        radius={layout.controlSize / 2}
        className="g-tb-plate right"
        style={{ width: plate(rightCount) }}
      >
        {compareOpen && !phone ? (
          <IconButtonGlass
            label="Close Compare"
            onClick={() => shell?.setCompareOpen(false)}
          >
            <X aria-hidden className="size-5" />
          </IconButtonGlass>
        ) : null}
        {phone && !compareOpen ? (
          <IconButtonGlass label="New chat" onClick={onNewChat}>
            <SquarePen aria-hidden className="size-5" />
          </IconButtonGlass>
        ) : null}
        {onShareConversation && canShareConversation && !phone && !compareOpen ? (
          <IconButtonGlass label="Share chat" onClick={onShareConversation}>
            <Share aria-hidden className="size-5" />
          </IconButtonGlass>
        ) : null}
        {newChatPair ? (
          <>
            <IconButtonGlass
              ref={temporaryRef}
              label="Temporary chat"
              aria-pressed={Boolean(isTemporary)}
              onClick={onToggleTemporary}
            >
              <Ghost aria-hidden className="size-5" />
            </IconButtonGlass>
            <IconButtonGlass label="Compare models" onClick={onToggleCompare}>
              <Columns2 aria-hidden className="size-5" />
            </IconButtonGlass>
          </>
        ) : null}
        {newChatPair || (compareOpen && !phone) ? null : (
          <MenuGlass>
            <MenuGlassTrigger
              ref={menuTriggerRef}
              className="g-ibtn"
              aria-label="Chat menu"
            >
              <MoreHorizontal aria-hidden className="size-5" />
            </MenuGlassTrigger>
            <MenuGlassContent>
              {/* Toggling starts a fresh chat and mounts the temporary-chat
                  banner under the header, so the menu closes: left open it
                  covers the banner's "Turn off" button (axe target-size). */}
              <MenuGlassCheckboxItem
                checked={Boolean(isTemporary)}
                icon={<Ghost aria-hidden className="size-4" />}
                onCheckedChange={onToggleTemporary}
              >
                Temporary chat
              </MenuGlassCheckboxItem>
              {onToggleCompare ? (
                <MenuGlassItem
                  icon={<Columns2 aria-hidden className="size-4" />}
                  onClick={onToggleCompare}
                >
                  Compare Models
                </MenuGlassItem>
              ) : null}
              {onCopyConversation && canCopyConversation ? (
                <MenuGlassItem
                  icon={<ClipboardCopy aria-hidden className="size-4" />}
                  onClick={onCopyConversation}
                >
                  Copy conversation
                </MenuGlassItem>
              ) : null}
              {onDownloadConversation && canDownloadConversation ? (
                <MenuGlassItem
                  icon={<Download aria-hidden className="size-4" />}
                  onClick={onDownloadConversation}
                >
                  Download Markdown
                </MenuGlassItem>
              ) : null}
              {onDownloadDocx && canDownloadConversation ? (
                <MenuGlassItem
                  icon={<FileText aria-hidden className="size-4" />}
                  onClick={onDownloadDocx}
                >
                  Download Word (.docx)
                </MenuGlassItem>
              ) : null}
              {onPrintConversation && canDownloadConversation ? (
                <MenuGlassItem
                  icon={<Printer aria-hidden className="size-4" />}
                  onClick={onPrintConversation}
                >
                  Save as PDF
                </MenuGlassItem>
              ) : null}
              {onShareConversation && canShareConversation && phone ? (
                <MenuGlassItem
                  icon={<Share aria-hidden className="size-4" />}
                  onClick={onShareConversation}
                >
                  Share chat
                </MenuGlassItem>
              ) : null}
            </MenuGlassContent>
          </MenuGlass>
        )}
      </Glass>
      ) : null}
    </header>
  );
}
