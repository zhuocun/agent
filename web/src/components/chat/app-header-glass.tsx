"use client";

import { useSyncExternalStore } from "react";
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

import type { AppHeaderProps } from "@/components/chat/app-header";
import { Glass } from "@/components/glass/glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import {
  MenuGlass,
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
}: AppHeaderProps & { title?: string }) {
  const shell = useGlassShell();
  const layout = useLayout({
    listOpen: sidebarOpen ?? true,
    listFloated: shell?.listFloated ?? false,
  });
  const phone = layout.mode === "phone";
  const listHidden = phone || layout.list === "hidden";
  const observedTitle = useSyncExternalStore(
    subscribeToolbarTitle,
    readToolbarTitle,
    () => "",
  );
  const liveTitle = title ?? observedTitle;

  const leftCount = (listHidden ? 1 : 0) + (onOpenCommandPalette ? 1 : 0) + (phone ? 0 : 1);
  const rightCount =
    1 +
    (phone ? 1 : 0) +
    (onShareConversation && canShareConversation && !phone ? 1 : 0);
  const plateGap = phone ? 4 : 6;
  const plate = (count: number) =>
    Math.max(1, count) * layout.controlSize + (count > 1 ? plateGap : 0);
  const titleLeft = phone
    ? 120
    : leftCount
      ? 16 + plate(leftCount) + 14
      : 22;
  const titleRight = phone ? 120 : rightCount ? 16 + plate(rightCount) + 14 : 20;

  return (
    <header aria-label="Chat toolbar" className="g-toolbar">
      {leftCount > 0 ? (
        <Glass
          level="control"
          radius={layout.controlSize / 2}
          className="g-tb-plate left"
          style={{ width: plate(leftCount) }}
        >
          {listHidden ? (
            <IconButtonGlass
              label="Open sidebar"
              onClick={() => {
                haptic("selection");
                if (phone) onOpenMobileNav?.();
                else if (sidebarOpen && shell) shell.floatList();
                else onOpenSidebar?.();
              }}
            >
              <Menu aria-hidden className="size-5" />
            </IconButtonGlass>
          ) : null}
          {onOpenCommandPalette ? (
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
      <h1
        className="g-toolbar-title"
        style={{ left: titleLeft, right: titleRight }}
      >
        {liveTitle}
      </h1>
      <Glass
        level="control"
        radius={layout.controlSize / 2}
        className="g-tb-plate right"
        style={{ width: plate(rightCount) }}
      >
        {phone ? (
          <IconButtonGlass label="New chat" onClick={onNewChat}>
            <SquarePen aria-hidden className="size-5" />
          </IconButtonGlass>
        ) : null}
        {onShareConversation && canShareConversation && !phone ? (
          <IconButtonGlass label="Share chat" onClick={onShareConversation}>
            <Share aria-hidden className="size-5" />
          </IconButtonGlass>
        ) : null}
        <MenuGlass>
          <MenuGlassTrigger className="g-ibtn" aria-label="Chat menu">
            <MoreHorizontal aria-hidden className="size-5" />
          </MenuGlassTrigger>
          <MenuGlassContent>
            <MenuGlassItem onClick={onToggleTemporary}>
              <Ghost aria-hidden className="size-4" />
              {isTemporary ? "Turn off temporary chat" : "Temporary chat"}
            </MenuGlassItem>
            {onCopyConversation && canCopyConversation ? (
              <MenuGlassItem onClick={onCopyConversation}>
                <ClipboardCopy aria-hidden className="size-4" />
                Copy conversation
              </MenuGlassItem>
            ) : null}
            {onDownloadConversation && canDownloadConversation ? (
              <MenuGlassItem onClick={onDownloadConversation}>
                <Download aria-hidden className="size-4" />
                Download Markdown
              </MenuGlassItem>
            ) : null}
            {onDownloadDocx && canDownloadConversation ? (
              <MenuGlassItem onClick={onDownloadDocx}>
                <FileText aria-hidden className="size-4" />
                Download Word (.docx)
              </MenuGlassItem>
            ) : null}
            {onPrintConversation && canDownloadConversation ? (
              <MenuGlassItem onClick={onPrintConversation}>
                <Printer aria-hidden className="size-4" />
                Save as PDF
              </MenuGlassItem>
            ) : null}
            {onShareConversation && canShareConversation && phone ? (
              <MenuGlassItem onClick={onShareConversation}>
                <Share aria-hidden className="size-4" />
                Share chat
              </MenuGlassItem>
            ) : null}
          </MenuGlassContent>
        </MenuGlass>
      </Glass>
    </header>
  );
}
