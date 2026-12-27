"use client";

import { useId, useRef, useState, type JSX } from "react";

import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  ConfirmDialogGlass,
  GroupGlass,
  useDialogKeyboardLift,
} from "@/components/chat/dialogs-glass-kit";
import {
  ApiError,
  ApiNetworkError,
  createShareLink,
  deleteShareLink,
} from "@/lib/apiClient";

import "./dialogs-glass.css";

export interface ShareDialogGlassProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string | null;
  conversationTitle: string | null;
}

function messageForError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.status === 404) {
      return "This conversation can't be shared.";
    }
    if (cause.status === 429) {
      return "Too many attempts. Try again in a minute.";
    }
    return cause.body || cause.title;
  }
  if (cause instanceof ApiNetworkError) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  return "Something went wrong. Please try again.";
}

function absoluteShareUrl(sharePath: string): string {
  if (typeof window === "undefined") return sharePath;
  return new URL(sharePath, window.location.origin).toString();
}

interface ShareSession {
  open: boolean;
  conversationId: string | null;
  url: string | null;
  status: string | null;
  copied: boolean;
  error: string | null;
}

export function ShareDialogGlass({
  open,
  onOpenChange,
  conversationId,
  conversationTitle,
}: ShareDialogGlassProps): JSX.Element {
  const urlFieldId = useId();
  const errorId = useId();

  const [session, setSession] = useState<ShareSession>(() => ({
    open,
    conversationId,
    url: null,
    status: null,
    copied: false,
    error: null,
  }));
  const [pending, setPending] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState(false);
  const lastPendingRevokeRef = useRef(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const removeLinkRef = useRef<HTMLButtonElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useDialogKeyboardLift(open);

  if (session.open !== open || session.conversationId !== conversationId) {
    setSession({
      open,
      conversationId,
      url: null,
      status: null,
      copied: false,
      error: null,
    });
    setPendingRevoke(false);
    setRevoking(false);
    setRevokeError(null);
  }

  const shareUrl =
    session.conversationId === conversationId ? session.url : null;

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      setPending(false);
      setPendingRevoke(false);
      setRevoking(false);
      setRevokeError(null);
      setSession((current) => ({
        open: false,
        conversationId: current.conversationId,
        url: null,
        status: null,
        copied: false,
        error: null,
      }));
    }
    onOpenChange(next);
  };

  const handleCreate = async () => {
    if (pending || conversationId === null) return;
    const targetId = conversationId;
    setPending(true);
    setSession((current) =>
      current.open && current.conversationId === targetId
        ? { ...current, error: null, status: null }
        : current,
    );
    try {
      const result = await createShareLink(targetId);
      const url = absoluteShareUrl(result.sharePath);
      setSession((current) =>
        current.open && current.conversationId === targetId
          ? { ...current, url, status: "Share link created", error: null }
          : current,
      );
    } catch (cause) {
      const message = messageForError(cause);
      setSession((current) =>
        current.open && current.conversationId === targetId
          ? { ...current, error: message }
          : current,
      );
    } finally {
      setPending(false);
    }
  };

  const requestRevoke = (): void => {
    if (pending || revoking || conversationId === null || !shareUrl) return;
    setRevokeError(null);
    lastPendingRevokeRef.current = true;
    setPendingRevoke(true);
  };

  const closeRevokeConfirm = (): void => {
    if (revoking) return;
    setPendingRevoke(false);
    setRevokeError(null);
    window.requestAnimationFrame(() => {
      const trigger = removeLinkRef.current;
      if (trigger && document.contains(trigger)) trigger.focus();
    });
  };

  const handleRevoke = async () => {
    if (pending || revoking || conversationId === null) return;
    const targetId = conversationId;
    setRevoking(true);
    setPending(true);
    setRevokeError(null);
    setSession((current) =>
      current.open && current.conversationId === targetId
        ? { ...current, error: null, status: null }
        : current,
    );
    try {
      await deleteShareLink(targetId);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      lastPendingRevokeRef.current = false;
      setPendingRevoke(false);
      setSession((current) =>
        current.open && current.conversationId === targetId
          ? {
              ...current,
              url: null,
              copied: false,
              status: "Link removed",
              error: null,
            }
          : current,
      );
      window.requestAnimationFrame(() => {
        const createButton = document.querySelector<HTMLElement>(
          '[data-testid="share-create-link"]',
        );
        createButton?.focus();
      });
    } catch (cause) {
      setRevokeError(messageForError(cause));
    } finally {
      setRevoking(false);
      setPending(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    const confirmCopied = () => {
      setSession((current) =>
        current.url === null
          ? current
          : { ...current, copied: true, status: "Link copied" },
      );
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setSession((current) => ({ ...current, copied: false }));
      }, 2000);
    };

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        confirmCopied();
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      const field = document.getElementById(
        urlFieldId,
      ) as HTMLInputElement | null;
      if (field) {
        field.focus();
        field.select();
      }
      setSession((current) =>
        current.url === null
          ? current
          : { ...current, status: "Press Ctrl/Cmd+C to copy the link." },
      );
    }
  };

  const handlePreview = () => {
    if (!shareUrl) return;
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <>
      <DialogGlass open={open} onOpenChange={handleOpenChange}>
        <DialogGlassContent className="g-dlg-share">
          <DialogGlassTitle>Share Chat</DialogGlassTitle>
          <p className="g-share-copy t-bd">
            Anyone with the link can read this chat. Costs and usage are hidden.
          </p>
          {conversationTitle ? (
            <p className="g-lead-copy t-fn">
              Create a public link to &quot;{conversationTitle}&quot;.
            </p>
          ) : null}

          {shareUrl ? (
            <GroupGlass>
              <div className="g-cl">
                <span className="g-m">
                  <span className="t-bd" style={{ display: "block" }}>
                    {shareUrl}
                  </span>
                  <span className="t-fn" style={{ display: "block", marginTop: 1 }}>
                    Public link
                  </span>
                </span>
                <input
                  id={urlFieldId}
                  type="text"
                  value={shareUrl}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                  aria-label="Public share link"
                  className="sr-only"
                />
              </div>
              <button
                type="button"
                className="g-cl g-act"
                onClick={() => void handleCopy()}
              >
                {session.copied ? "Copied" : "Copy Link"}
              </button>
              <button
                type="button"
                className="g-cl g-act"
                onClick={handlePreview}
              >
                Preview Shared Page
              </button>
              <button
                ref={removeLinkRef}
                type="button"
                className="g-cl g-act g-red"
                onClick={requestRevoke}
                disabled={pending || conversationId === null}
                data-testid="share-remove-link"
              >
                Remove Link
              </button>
            </GroupGlass>
          ) : (
            <div className="g-share-create">
              <ButtonGlass
                type="button"
                variant="primary"
                onClick={() => void handleCreate()}
                disabled={pending || conversationId === null}
                data-testid="share-create-link"
              >
                {pending ? "Creating link..." : "Create Link"}
              </ButtonGlass>
            </div>
          )}

          {session.error ? (
            <p id={errorId} role="alert" className="g-note">
              {session.error}
            </p>
          ) : null}

          <p role="status" className="sr-only">
            {session.status}
          </p>
        </DialogGlassContent>
      </DialogGlass>

      <ConfirmDialogGlass
        open={pendingRevoke}
        title="Remove share link?"
        body="The existing link stops working. Anyone who has it will no longer be able to view this conversation."
        action={revoking ? "Removing" : "Remove Link"}
        pending={revoking}
        error={revokeError}
        cancelTestId="share-revoke-cancel"
        actionTestId="share-revoke-confirm"
        onCancel={closeRevokeConfirm}
        onConfirm={() => void handleRevoke()}
      />
    </>
  );
}
