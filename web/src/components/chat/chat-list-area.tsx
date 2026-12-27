"use client";

import type { ComponentType } from "react";

import { CommandPalette } from "@/components/chat/lazy-chat-surfaces";
import type { CommandAction } from "@/components/chat/command-palette";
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
import type { ConversationSummary, Project, Tag } from "@/lib/types";

export type ChatListSidebarProps = SidebarProps & {
  listLoading?: boolean;
  listFailed?: boolean;
  onRetryList?: () => void;
};

function ChatListLoadFailure({
  onRetryList,
}: {
  onRetryList?: () => void;
}) {
  return (
    <div role="alert">
      <p>Couldn&apos;t Load Your Chats</p>
      <button type="button" onClick={() => onRetryList?.()}>
        Try Again
      </button>
    </div>
  );
}

export function ChatListSidebar(props: ChatListSidebarProps) {
  const Glass = (useGlassArea("sidebar") as ComponentType<
        ChatListSidebarProps & { current: typeof Sidebar }
      > | null);
  const failure = props.listFailed ? (
    <ChatListLoadFailure onRetryList={props.onRetryList} />
  ) : null;

  if (Glass) {
    const View = Glass;
    return (
      <>
        {failure}
        <View current={Sidebar} {...props} />
      </>
    );
  }
  const {
    listLoading: _listLoading,
    listFailed: _listFailed,
    onRetryList: _onRetryList,
    ...sidebarProps
  } = props;
  void _listLoading;
  void _listFailed;
  void _onRetryList;
  return <Sidebar {...sidebarProps} />;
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
