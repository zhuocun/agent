"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { FileText, Image as ImageIcon, MoreHorizontal } from "lucide-react";

import type { UserMessage } from "@/components/chat/user-message";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";
import {
  ContextMenuGlass,
  ContextMenuGlassTrigger,
  MenuGlass,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import { formatAttachmentSize } from "@/lib/format-attachment-size";
import type { MessagePart } from "@/lib/types";

import "./message-list-glass.css";

const MAX_EDIT_HEIGHT = 320;
export const EDIT_QUESTION_EVENT = "glassbell-edit-question";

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

function isNewestQuestion(node: HTMLElement | null): boolean {
  if (!node) return true;
  const row = node.closest("[data-message-role='user']");
  if (!row) return true;
  let next = row.nextElementSibling;
  while (next) {
    if (next.getAttribute("data-message-role") === "user") return false;
    next = next.nextElementSibling;
  }
  return true;
}

function hasLaterQuestion(node: HTMLElement | null): boolean {
  if (!node) return false;
  const row = node.closest("[data-message-role='user']");
  if (!row) return false;
  let next = row.nextElementSibling;
  while (next) {
    if (next.getAttribute("data-message-role") === "user") return true;
    next = next.nextElementSibling;
  }
  return false;
}

export function UserMessageGlass({
  current: _Current,
  message,
  onEdit,
  onBranch,
  canEdit,
  canBranch,
  isBranching,
  readOnly = false,
}: ComponentProps<typeof UserMessage> & {
  current: ComponentType<ComponentProps<typeof UserMessage>>;
  readOnly?: boolean;
}) {
  void _Current;
  const text = message.parts
    .filter((part): part is Extract<MessagePart, { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("\n\n");
  const attachments = message.parts.filter(
    (part): part is Extract<MessagePart, { type: "attachment" }> =>
      part.type === "attachment",
  );

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [editSaveFailed, setEditSaveFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [newest, setNewest] = useState(true);
  const [replaceLater, setReplaceLater] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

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
    setNewest(isNewestQuestion(rootRef.current));
    setReplaceLater(hasLaterQuestion(rootRef.current));
  }, [message.id, isEditing]);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const onEditRequest = () => {
      if (!editable) return;
      setDraft(text);
      setIsEditing(true);
    };
    node.addEventListener(EDIT_QUESTION_EVENT, onEditRequest);
    return () => node.removeEventListener(EDIT_QUESTION_EVENT, onEditRequest);
  }, [editable, text]);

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
      window.setTimeout(() => setCopied(false), 1500);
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
        window.setTimeout(() => setCopyFailed(false), 1500);
      }
    }
  };

  const enterEdit = () => {
    setDraft(text);
    setIsEditing(true);
    setMenuOpen(false);
  };

  const cancelEdit = () => {
    setDiscardOpen(false);
    setIsEditing(false);
    setDraft(text);
  };

  const requestCancel = () => {
    if (draft === text) {
      cancelEdit();
      return;
    }
    setDiscardOpen(true);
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

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      requestCancel();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (editable) saveEdit();
    }
  };

  const handleToggleActive = useCallback((event: MouseEvent) => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    if (!window.matchMedia("(hover: none)").matches) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        "button, a, [role='button'], [role='menuitem'], textarea, input, select, [contenteditable='true']",
      )
    ) {
      return;
    }
    const root = rootRef.current;
    if (!root) return;
    root.dataset.active = root.dataset.active === "true" ? "false" : "true";
  }, []);

  const menu = (
    <MenuGlass open={menuOpen} onOpenChange={setMenuOpen}>
      <MenuGlassTrigger
        render={
          <button
            type="button"
            className={newest ? "g-more" : "g-more quiet"}
            aria-label="More actions"
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
        }
      />
      <MenuGlassContent>
        <MenuGlassItem
          onClick={() => {
            void handleCopy();
          }}
        >
          Copy
        </MenuGlassItem>
        {editable ? (
          <MenuGlassItem onClick={enterEdit}>Edit</MenuGlassItem>
        ) : null}
        {onBranch ? (
          <MenuGlassItem
            disabled={!canBranch || isBranching}
            onClick={() => onBranch()}
          >
            {isBranching ? "Branching" : "Branch in New Chat"}
          </MenuGlassItem>
        ) : null}
      </MenuGlassContent>
    </MenuGlass>
  );

  if (isEditing) {
    return (
      <div
        ref={rootRef}
        className="g-turn g-edit"
        role="article"
        aria-label="You"
        data-glass-mount="user-message-glass"
      >
        <label data-testid="user-message-edit">
          <span className="sr-only">Edit message</span>
          <textarea
            ref={textareaRef}
            rows={4}
            value={draft}
            aria-label="Edit message"
            onChange={(event) => {
              setDraft(event.target.value);
              autoGrow();
            }}
            onKeyDown={onKeyDown}
          />
        </label>
        {replaceLater ? (
          <p className="g-edit-note">
            Sending again replaces everything after this message.
          </p>
        ) : null}
        <div className="g-btns">
          <ConfirmGlass
            open={discardOpen}
            onOpenChange={(open) => {
              if (open) {
                requestCancel();
                return;
              }
              setDiscardOpen(false);
              textareaRef.current?.focus();
            }}
          >
            <ConfirmGlassTrigger
              render={
                <ButtonGlass type="button" size="sm">
                  Cancel
                </ButtonGlass>
              }
            />
            <ConfirmGlassContent
              title="Discard Changes?"
              body="Your original message stays as it was."
              action="Discard Changes"
              cancel="Keep Editing"
              onConfirm={cancelEdit}
            />
          </ConfirmGlass>
          <ButtonGlass
            type="button"
            size="sm"
            variant="primary"
            onClick={saveEdit}
            disabled={!canSave || submitting}
          >
            Send Again
          </ButtonGlass>
        </div>
        {editSaveFailed ? (
          <p className="g-edit-note" role="alert">
            Couldn&apos;t save. Try again.
          </p>
        ) : null}
      </div>
    );
  }

  if (readOnly) {
    return (
      <div
        ref={rootRef}
        className="g-turn"
        role="article"
        aria-label="You"
        data-glass-mount="user-message-glass"
      >
        <div className="g-u">
          <div className="g-bb" data-testid="user-message-text">
            {text}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className="g-turn"
      role="article"
      aria-label="You"
      data-glass-mount="user-message-glass"
      onClick={handleToggleActive}
    >
      <span
        className="g-copy-status"
        role="status"
        aria-live="polite"
        aria-label="Copy status"
      >
        {copied ? "Copied" : copyFailed ? "Copy failed" : ""}
      </span>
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
            <ImageIcon aria-hidden className="g-sec" size={20} />
          ) : (
            <FileText aria-hidden className="g-sec" size={20} />
          )}
          <span className="g-att-name">{attachment.name}</span>
          <span className="g-sec">
            {formatAttachmentSize(attachment.sizeBytes)} · Request only
          </span>
        </div>
      ))}
      <ContextMenuGlass>
        <ContextMenuGlassTrigger
          render={
            <div className="g-u">
              {menu}
              <div className="g-bb" data-testid="user-message-text">
                {text}
              </div>
            </div>
          }
        />
        <MenuGlassContent>
          <MenuGlassItem
            onClick={() => {
              void handleCopy();
            }}
          >
            Copy
          </MenuGlassItem>
          {editable ? (
            <MenuGlassItem onClick={enterEdit}>Edit</MenuGlassItem>
          ) : null}
          {onBranch ? (
            <MenuGlassItem
              disabled={!canBranch || isBranching}
              onClick={() => onBranch()}
            >
              {isBranching ? "Branching" : "Branch in New Chat"}
            </MenuGlassItem>
          ) : null}
        </MenuGlassContent>
      </ContextMenuGlass>
    </div>
  );
}
