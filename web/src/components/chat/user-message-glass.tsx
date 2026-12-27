"use client";

import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  Copy,
  FileText,
  GitBranch,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
} from "lucide-react";

import { ButtonGlass } from "@/components/ui/button-glass";
import {
  ContextMenuGlass,
  ContextMenuGlassTrigger,
  MenuGlass,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import { formatAttachmentSize } from "@/lib/format-attachment-size";
import type { ChatMessage, MessagePart } from "@/lib/types";
import { cn } from "@/lib/utils";

import "./message-list-glass.css";

export interface UserMessageGlassProps {
  message: ChatMessage;
  onEdit?: (newText: string) => void;
  onBranch?: () => void;
  canEdit?: boolean;
  canBranch?: boolean;
  isBranching?: boolean;
  quietActions?: boolean;
  replacesLater?: boolean;
}

const MAX_EDIT_HEIGHT = 320;

function attachmentIconType(
  mediaType: Extract<MessagePart, { type: "attachment" }>["mediaType"],
) {
  return mediaType === "image" ? "image" : "file";
}

function legacyCopy(value: string): boolean {
  if (typeof document === "undefined") return false;
  const ta = document.createElement("textarea");
  ta.value = value;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-9999px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  try {
    ta.focus();
    ta.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(ta);
  }
}

function UserMessageGlassInner({
  message,
  onEdit,
  onBranch,
  canEdit,
  canBranch,
  isBranching,
  quietActions = false,
  replacesLater = false,
}: UserMessageGlassProps) {
  const text = message.parts
    .filter((p): p is Extract<MessagePart, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join("\n\n");
  const attachments = message.parts.filter(
    (p): p is Extract<MessagePart, { type: "attachment" }> =>
      p.type === "attachment",
  );

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [editSaveFailed, setEditSaveFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const editable = !!onEdit && !!canEdit;
  const trimmed = draft.trim();
  const canSave = trimmed.length > 0 && draft !== text;

  const autoGrow = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, MAX_EDIT_HEIGHT)}px`;
  };

  useEffect(() => {
    if (!isEditing) return;
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus();
    const end = ta.value.length;
    ta.setSelectionRange(end, end);
    autoGrow();
  }, [isEditing]);

  const handleCopy = async () => {
    const markCopied = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    };
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        markCopied();
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      if (legacyCopy(text)) {
        markCopied();
      } else {
        setCopyFailed(true);
        setTimeout(() => setCopyFailed(false), 1500);
      }
    }
  };

  const enterEdit = () => {
    setDraft(text);
    setIsEditing(true);
  };

  const cancelEdit = () => {
    setIsEditing(false);
    setDraft(text);
  };

  const saveEdit = () => {
    if (submitting || !canSave || !onEdit) return;
    setSubmitting(true);
    setEditSaveFailed(false);
    try {
      onEdit(trimmed);
    } catch {
      setSubmitting(false);
      setEditSaveFailed(true);
      return;
    }
    setSubmitting(false);
    setIsEditing(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape") {
      e.preventDefault();
      cancelEdit();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (editable) saveEdit();
    }
  };

  const menuItems = (
    <>
      <MenuGlassItem
        icon={<Copy size={17} />}
        onClick={() => {
          void handleCopy();
        }}
      >
        {copied ? "Copied" : copyFailed ? "Copy failed" : "Copy"}
      </MenuGlassItem>
      {editable ? (
        <MenuGlassItem icon={<Pencil size={17} />} onClick={enterEdit}>
          Edit
        </MenuGlassItem>
      ) : null}
      {onBranch ? (
        <MenuGlassItem
          icon={<GitBranch size={17} />}
          disabled={!canBranch || isBranching}
          onClick={onBranch}
        >
          {isBranching ? "Branching" : "Branch in new chat"}
        </MenuGlassItem>
      ) : null}
    </>
  );

  if (isEditing) {
    return (
      <div className="g-turn g-edit" role="article" aria-label="You">
        <div data-testid="user-message-edit">
          <label className="block">
            <span className="sr-only">Edit message</span>
            <textarea
              ref={textareaRef}
              rows={4}
              value={draft}
              aria-label="Edit message"
              onChange={(e) => {
                setDraft(e.target.value);
                autoGrow();
              }}
              onKeyDown={onKeyDown}
            />
          </label>
        </div>
        {replacesLater ? (
          <p className="g-edit-note">
            Sending again replaces everything after this message.
          </p>
        ) : null}
        <div className="g-btns">
          <ButtonGlass type="button" size="sm" onClick={cancelEdit}>
            Cancel
          </ButtonGlass>
          <ButtonGlass
            type="button"
            size="sm"
            variant="primary"
            onClick={saveEdit}
            disabled={!canSave || submitting}
            aria-label="Save and resubmit"
          >
            Send Again
          </ButtonGlass>
        </div>
        {editSaveFailed ? (
          <p className="g-edit-note" role="alert">
            Couldn&apos;t save — try again
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="g-turn" role="article" aria-label="You">
      {attachments.map((attachment) => (
        <div
          key={attachment.id}
          className="g-att"
          title="File content was used for this request only and is not stored."
          aria-label={`${attachment.name}, ${formatAttachmentSize(
            attachment.sizeBytes,
          )}, request only`}
        >
          {attachmentIconType(attachment.mediaType) === "image" ? (
            <ImageIcon aria-hidden className="sec" size={20} />
          ) : (
            <FileText aria-hidden className="sec" size={20} />
          )}
          <span className="g-att-name">{attachment.name}</span>
          <span className="sec">
            {formatAttachmentSize(attachment.sizeBytes)} · Request only
          </span>
        </div>
      ))}
      <ContextMenuGlass>
        <ContextMenuGlassTrigger
          render={
            <div className="g-u">
              <MenuGlass open={menuOpen} onOpenChange={setMenuOpen}>
                <MenuGlassTrigger
                  render={
                    <button
                      type="button"
                      className={cn("g-more", quietActions && "quiet")}
                      aria-label="Message options"
                    >
                      <MoreHorizontal size={20} />
                    </button>
                  }
                />
                <MenuGlassContent width={252}>{menuItems}</MenuGlassContent>
              </MenuGlass>
              <div data-testid="user-message-text" className="g-bb">
                {text}
              </div>
            </div>
          }
        />
        <MenuGlassContent width={252}>{menuItems}</MenuGlassContent>
      </ContextMenuGlass>
      <span className="sr-only" role="status" aria-live="polite" aria-label="Copy status">
        {copied ? "Copied" : copyFailed ? "Copy failed" : ""}
      </span>
    </div>
  );
}

function propsEqual(
  prev: UserMessageGlassProps,
  next: UserMessageGlassProps,
): boolean {
  return (
    prev.message === next.message &&
    prev.onEdit === next.onEdit &&
    prev.onBranch === next.onBranch &&
    prev.canEdit === next.canEdit &&
    prev.canBranch === next.canBranch &&
    prev.isBranching === next.isBranching &&
    prev.quietActions === next.quietActions &&
    prev.replacesLater === next.replacesLater
  );
}

export const UserMessageGlass = memo(UserMessageGlassInner, propsEqual);

export function userMessageText(message: ChatMessage): string {
  return message.parts
    .filter((p): p is Extract<MessagePart, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join("\n\n");
}

export function openUserMenuFromEvent(event: MouseEvent<HTMLElement>): void {
  event.preventDefault();
}
