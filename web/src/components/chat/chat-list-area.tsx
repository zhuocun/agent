"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type RefObject,
} from "react";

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
import {
  loadDialogImpl,
  overlaysAreRequested,
  peekModule,
} from "@/lib/lazy-overlay";
import type { ConversationSummary, Project, Tag } from "@/lib/types";

export type ChatListSidebarProps = SidebarProps & {
  listLoading?: boolean;
  listFailed?: boolean;
  onRetryList?: () => void;
};

type GlassSidebar = ComponentType<
  ChatListSidebarProps & { current: typeof Sidebar }
>;

const SIDEBAR_IDLE_MS = 100;

// What the current sidebar would lose if it were replaced now.
function sidebarInUse(host: HTMLElement): boolean {
  // A press that has not become a click yet.
  if (host.matches(":active")) return true;
  // An open menu, including one whose code is still loading.
  if (host.querySelector('[aria-haspopup][aria-expanded="true"]')) return true;
  if (document.querySelector('[role="menu"], [data-slot="dialog-content"]')) {
    return true;
  }
  // A dialog that a menu item asked for, before its code has arrived.
  if (overlaysAreRequested() && !peekModule(loadDialogImpl)) return true;
  if (host.querySelector('[data-testid="sidebar-bulk-bar"]')) return true;
  // The wide glass sidebar has no search field, so search text would go on
  // filtering its list with no way to see or clear it.
  if (host.querySelector<HTMLInputElement>('input[type="search"]')?.value) {
    return true;
  }
  const active = document.activeElement;
  return active instanceof HTMLInputElement && host.contains(active);
}

// The glass sidebar can finish loading while the current one is in use. An idle
// sidebar is replaced at once. A busy one is replaced after two idle checks in a
// row, so that a menu item that opens a dialog or a rename field has time to do
// it after the menu closes.
function useSidebarWhenIdle(
  loaded: GlassSidebar | null,
  markerRef: RefObject<HTMLSpanElement | null>,
): boolean {
  const [shown, setShown] = useState<GlassSidebar | null>(() => loaded);

  useEffect(() => {
    const host = markerRef.current?.parentElement;
    if (!loaded || shown === loaded || !host) return;
    let neededChecks = 1;
    let idleChecks = 0;
    let timer = 0;
    const check = () => {
      if (sidebarInUse(host)) {
        neededChecks = 2;
        idleChecks = 0;
      } else {
        idleChecks += 1;
      }
      if (idleChecks === neededChecks) setShown(() => loaded);
      else timer = window.setTimeout(check, SIDEBAR_IDLE_MS);
    };
    timer = window.setTimeout(check, 0);
    return () => window.clearTimeout(timer);
  }, [loaded, shown, markerRef]);

  return shown === loaded;
}

export function ChatListSidebar(props: ChatListSidebarProps) {
  const Glass = useGlassArea("sidebar") as GlassSidebar | null;
  const markerRef = useRef<HTMLSpanElement>(null);
  const ready = useSidebarWhenIdle(Glass, markerRef);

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
  void _listLoading;
  const current = <Sidebar {...sidebarProps} hideEmptyChats={!!listFailed} />;
  // The fragment stays when the marker appears, so the sidebar is not remounted.
  return (
    <>
      {listFailed ? (
        <div data-chat-list-failed="">
          <ChatListLoadFailure onRetryList={onRetryList} />
          {current}
        </div>
      ) : (
        current
      )}
      {Glass ? <span hidden ref={markerRef} /> : null}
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
