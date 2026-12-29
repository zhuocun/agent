"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { flushSync } from "react-dom";

import { CommandPalette } from "@/components/chat/lazy-chat-surfaces";
import type { CommandAction } from "@/components/chat/command-palette";
import { ChatListLoadFailure } from "@/components/chat/chat-list-load-failure";
import { Sidebar, type SidebarProps } from "@/components/chat/sidebar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  useGlassArea,
} from "@/lib/glass-published-areas";
import { useGlassShell } from "@/lib/glass-shell-context";
import type { ConversationSummary, Project, Tag } from "@/lib/types";
import {
  holdFocus,
  hostInUse,
  useSwapWhenIdle,
} from "@/lib/use-swap-when-idle";
import { pressed } from "@/lib/when-no-press";

export type ChatListSidebarProps = SidebarProps & {
  listLoading?: boolean;
  listFailed?: boolean;
  onRetryList?: () => void;
};

type GlassSidebar = ComponentType<
  ChatListSidebarProps & { current: typeof Sidebar }
>;

// What the current sidebar would lose if it were replaced now.
function sidebarInUse(host: HTMLElement, used = true): boolean {
  if (hostInUse(host, used)) return true;
  if (host.querySelector('[data-testid="sidebar-bulk-bar"]')) return true;
  // The wide glass sidebar has no search field, so search text would go on
  // filtering its list with no way to see or clear it.
  if (host.querySelector<HTMLInputElement>('input[type="search"]')?.value) {
    return true;
  }
  const active = document.activeElement;
  return active instanceof HTMLInputElement && host.contains(active);
}

export type SidebarWaitProps = {
  search: string;
  onSearchChange: (next: string) => void;
  onNewChat: () => void;
  // Unknown while the chats are still loading.
  count: number | null;
  failed: boolean;
  onRetry: () => void;
  onGiveUp: (host: HTMLElement) => void;
};

// The placeholder holds nothing a swap would lose, apart from a press or a
// word still being composed.
function placeholderInUse(host: HTMLElement): boolean {
  return pressed() || host.querySelector("[data-composing]") !== null;
}

// A list that gave up waiting is not replaced while it is on screen.
function shownListInUse(host: HTMLElement): boolean {
  return host.closest(".g-shell-list-screen") !== null || sidebarInUse(host);
}

export function ChatListSidebar(props: ChatListSidebarProps) {
  const Glass = useGlassArea("sidebar") as GlassSidebar | null;
  const Wait = useGlassArea(
    "sidebar-wait",
  ) as ComponentType<SidebarWaitProps> | null;
  const failed = useGlassArea("sidebar-failed") !== null;
  const phoneList = useGlassShell()?.phoneList;
  const [gaveUp, setGaveUp] = useState(false);
  const markerRef = useRef<HTMLSpanElement>(null);
  // Whether the shell arrived over an open list, whose sidebar may be in use.
  // Unknown until the shell reports; over once that list closes.
  const [underShell, setUnderShell] = useState<boolean | null>(null);
  if (underShell === null && phoneList !== undefined) setUnderShell(phoneList);
  else if (underShell && !phoneList) setUnderShell(false);
  // What has been pressed or typed in. Only a list that was used can have a
  // dialog on the way, so an unused one need not wait for the dialog's code.
  const usedRef = useRef(new Set<EventTarget>());
  const listInUse = useCallback(
    (host: HTMLElement) =>
      sidebarInUse(
        host,
        [...usedRef.current].some((node) => host.contains(node as Node)),
      ),
    [],
  );
  const idle = useSwapWhenIdle(underShell ? Wait : null, markerRef, listInUse);
  const waiting =
    phoneList && Wait !== null && !failed && !gaveUp && (!underShell || idle);
  const ready = useSwapWhenIdle(
    Glass,
    markerRef,
    waiting ? placeholderInUse : gaveUp ? shownListInUse : sidebarInUse,
  );
  // Nothing is noted once the list under the shell has been dealt with: the set
  // would keep every node pressed afterwards, long after it has left the page.
  const watching =
    underShell !== false &&
    !(underShell && Wait !== null && idle) &&
    !(Glass && ready);
  useEffect(() => {
    if (!watching || !document.documentElement.hasAttribute("data-glass")) return;
    const used = usedRef.current;
    const note = (event: Event) => {
      if (event.target) used.add(event.target);
    };
    document.addEventListener("pointerdown", note, true);
    document.addEventListener("keydown", note, true);
    return () => {
      document.removeEventListener("pointerdown", note, true);
      document.removeEventListener("keydown", note, true);
      used.clear();
    };
  }, [watching]);

  if (Glass && ready) {
    const View = Glass;
    return <View current={Sidebar} {...props} />;
  }
  const {
    listLoading: _listLoading,
    listFailed,
    onRetryList,
    ...sidebarProps
  } = props;
  const current = <Sidebar {...sidebarProps} hideEmptyChats={!!listFailed} />;
  // The fragment stays when the marker appears, so the sidebar is not remounted.
  return (
    <>
      {waiting ? (
        <Wait
          search={props.search}
          onSearchChange={props.onSearchChange}
          onNewChat={props.onNewChat}
          count={_listLoading ? null : props.conversations.length}
          failed={!!listFailed}
          onRetry={() => onRetryList?.()}
          onGiveUp={(host) => {
            const restoreFocus = holdFocus(host);
            flushSync(() => setGaveUp(true));
            restoreFocus();
          }}
        />
      ) : listFailed ? (
        <div data-chat-list-failed="">
          <ChatListLoadFailure onRetryList={onRetryList} />
          {current}
        </div>
      ) : (
        current
      )}
      {Glass || underShell ? <span hidden ref={markerRef} /> : null}
    </>
  );
}

export interface ChatListSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: CommandAction[];
  conversations: ConversationSummary[];
  activeId: string | null;
  onSelectConversation: (id: string) => void;
  projects: Project[];
  tags: Tag[];
  openInFilterMode: boolean;
}

export function ChatListSearch(props: ChatListSearchProps) {
  const Glass = (useGlassArea("command-palette") as ComponentType<
        ChatListSearchProps & { current: typeof CommandPalette }
      > | null);

  if (Glass && props.open) {
    const View = Glass;
    return <View current={CommandPalette} {...props} />;
  }
  return <CommandPalette {...props} />;
}

export interface ChatListCreateDialogProps {
  kind: null | "project" | "tag";
  lastKind: "project" | "tag" | null;
  draft: string;
  onDraftChange: (value: string) => void;
  onOpenKind: (kind: "project" | "tag") => void;
  onClose: () => void;
  onSubmit: () => void;
}

export function ChatListCreateDialog({
  kind,
  lastKind,
  draft,
  onDraftChange,
  onOpenKind,
  onClose,
  onSubmit,
}: ChatListCreateDialogProps) {
  return (
    <Dialog
      open={kind !== null}
      onOpenChange={(next) => {
        if (next) {
          if (lastKind) onOpenKind(lastKind);
          return;
        }
        onClose();
      }}
    >
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {kind === "tag" ? "New tag" : "New project"}
          </DialogTitle>
          <DialogDescription>
            {kind === "tag"
              ? "Name the tag. You can apply it to conversations from the sidebar."
              : "Name the project. You can file conversations into it from the sidebar."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <Input
            type="text"
            autoComplete="off"
            autoFocus
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            data-testid="palette-create-name-input"
            aria-label={kind === "tag" ? "Tag name" : "Project name"}
            placeholder={kind === "tag" ? "Tag name" : "Project name"}
            className="rounded-2xl border-0 bg-muted/50"
          />
          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              className="rounded-full"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={draft.trim().length === 0}
              data-testid="palette-create-submit"
              className="rounded-full"
            >
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface ChatListDeleteDraftDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function ChatListDeleteDraftDialog({
  open,
  onOpenChange,
  onConfirm,
}: ChatListDeleteDraftDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete this draft?</DialogTitle>
          <DialogDescription>This can&apos;t be undone.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="rounded-full"
            autoFocus
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="rounded-full"
            data-testid="confirm-delete-draft"
            onClick={onConfirm}
          >
            Delete Draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface ChatListDeleteConversationDialogProps {
  open: boolean;
  title: string | null;
  lastPendingId: string | null;
  onRestorePending: (id: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function ChatListDeleteConversationDialog({
  open,
  title,
  lastPendingId,
  onRestorePending,
  onClose,
  onConfirm,
}: ChatListDeleteConversationDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          if (lastPendingId) onRestorePending(lastPendingId);
          return;
        }
        onClose();
      }}
    >
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete conversation?</DialogTitle>
          <DialogDescription>
            {title
              ? `This will delete "${title}" permanently. This can't be undone.`
              : null}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            className="rounded-full"
            autoFocus
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onConfirm}
            className="rounded-full"
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
