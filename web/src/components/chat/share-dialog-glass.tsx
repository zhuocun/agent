"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type JSX,
} from "react";

import type { ShareDialog } from "@/components/chat/share-dialog";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";
import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import {
  PopoverGlass,
  PopoverGlassContent,
} from "@/components/ui/popover-glass";
import {
  ApiError,
  ApiNetworkError,
  createShareLink,
  deleteShareLink,
} from "@/lib/apiClient";
import { useLayout } from "@/lib/use-layout";

import "./dialogs-e2-glass.css";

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

function shareTokenFromUrl(url: string): string | null {
  try {
    const path = new URL(url).pathname;
    const token = path.split("/").filter(Boolean).at(-1);
    return token ?? null;
  } catch {
    return null;
  }
}

function visibleControl(selector: string): HTMLElement | null {
  const node = document.querySelector(selector);
  if (!(node instanceof HTMLElement)) return null;
  if (node.getClientRects().length === 0) return null;
  return node;
}

function shareAnchor(): HTMLElement | null {
  return (
    visibleControl('[aria-label="Share chat"]') ??
    visibleControl('[aria-label="Chat menu"]')
  );
}

function sharePopover(): HTMLElement | null {
  const popups = document.querySelectorAll('[data-slot="popover-content"]');
  for (const popup of popups) {
    if (!(popup instanceof HTMLElement)) continue;
    const title = popup.querySelector(".g-ti");
    if (title?.textContent === "Share Chat") return popup;
  }
  return null;
}

// PopoverGlassContent has no anchor prop. Without a trigger, Base UI leaves
// the positioner at opacity 0 and at the viewport corner. Place the open
// share popover by the Share chat button until the shared primitive can
// take an anchor.
function placeWideSharePopover(): void {
  const popup = sharePopover();
  const positioner = popup?.parentElement;
  if (!(popup instanceof HTMLElement) || !(positioner instanceof HTMLElement)) {
    return;
  }
  const pad = 12;
  const box = popup.getBoundingClientRect();
  const width = box.width || 380;
  const height = box.height || 186;
  const anchor = shareAnchor();
  let left = pad;
  let top = pad;
  if (anchor) {
    const anchorBox = anchor.getBoundingClientRect();
    left = Math.min(
      Math.max(pad, anchorBox.right - width),
      window.innerWidth - width - pad,
    );
    top = anchorBox.bottom + 8;
    if (top + height > window.innerHeight - pad) {
      top = Math.max(pad, anchorBox.top - 8 - height);
    }
  }
  positioner.style.opacity = "1";
  positioner.style.position = "fixed";
  positioner.style.inset = `${Math.round(top)}px auto auto ${Math.round(left)}px`;
  positioner.style.transform = "none";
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
  current: Current,
  open,
  onOpenChange,
  conversationId,
  conversationTitle,
}: ComponentProps<typeof ShareDialog> & {
  current: ComponentType<ComponentProps<typeof ShareDialog>>;
}): JSX.Element {
  void Current;
  void conversationTitle;
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const urlFieldId = useId();
  const [session, setSession] = useState<ShareSession>(() => ({
    open,
    conversationId,
    url: null,
    status: null,
    copied: false,
    error: null,
  }));
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  if (session.open !== open || session.conversationId !== conversationId) {
    setSession({
      open,
      conversationId,
      url: null,
      status: null,
      copied: false,
      error: null,
    });
    setPreview(false);
    setRevokeOpen(false);
    setRevoking(false);
    setRevokeError(null);
  }

  const shareUrl =
    session.conversationId === conversationId ? session.url : null;

  useEffect(() => {
    if (!open || phone) return;
    let raf = 0;
    const tick = () => {
      placeWideSharePopover();
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    window.addEventListener("resize", placeWideSharePopover);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", placeWideSharePopover);
    };
  }, [open, phone, shareUrl, preview]);

  useEffect(() => {
    if (!revokeOpen) return;
    let frames = 0;
    let raf = 0;
    const stamp = () => {
      const root = document.querySelector('[data-slot="confirm-content"]');
      if (root instanceof HTMLElement) {
        const buttons = [...root.querySelectorAll("button")];
        buttons
          .find((button) => button.textContent === "Cancel")
          ?.setAttribute("data-testid", "share-revoke-cancel");
        buttons
          .find((button) => button.textContent === "Remove Link")
          ?.setAttribute("data-testid", "share-revoke-confirm");
        return;
      }
      frames += 1;
      if (frames < 30) raf = window.requestAnimationFrame(stamp);
    };
    raf = window.requestAnimationFrame(stamp);
    return () => window.cancelAnimationFrame(raf);
  }, [revokeOpen]);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      setPending(false);
      setPreview(false);
      setRevokeOpen(false);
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

  const handleRevoke = async () => {
    if (pending || revoking || conversationId === null) return;
    const targetId = conversationId;
    setRevoking(true);
    setPending(true);
    setRevokeError(null);
    try {
      await deleteShareLink(targetId);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      setRevokeOpen(false);
      setPreview(false);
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
    } catch (cause) {
      setRevokeError(messageForError(cause));
    } finally {
      setRevoking(false);
      setPending(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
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
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      const field = document.getElementById(urlFieldId);
      if (field instanceof HTMLInputElement) {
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
    if (phone) {
      setPreview(true);
      return;
    }
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  };

  const token = shareUrl ? shareTokenFromUrl(shareUrl) : null;
  const body = preview && token ? (
    <iframe
      className="e2-preview"
      title="Shared Page"
      src={`/share/${token}`}
    />
  ) : (
    <>
      <p className="e2-share-copy">
        Anyone with the link can read this chat. Costs and usage are hidden.
      </p>
      {shareUrl ? (
        <section className="g-card e2-group">
          <div className="g-row">
            <span className="e2-row-main">
              <input
                id={urlFieldId}
                className="g-field"
                type="text"
                value={shareUrl}
                readOnly
                aria-label="Public share link"
                onFocus={(event) => event.currentTarget.select()}
              />
              <span className="e2-sub">Public link</span>
            </span>
          </div>
          <button type="button" className="g-row e2-act" onClick={() => void handleCopy()}>
            {session.copied ? "Copied" : "Copy Link"}
          </button>
          <button type="button" className="g-row e2-act" onClick={handlePreview}>
            Preview Shared Page
          </button>
          <ConfirmGlass open={revokeOpen} onOpenChange={setRevokeOpen}>
            <ConfirmGlassTrigger
              className="g-row e2-act e2-red"
              data-testid="share-remove-link"
              disabled={pending || conversationId === null}
            >
              Remove Link
            </ConfirmGlassTrigger>
            <ConfirmGlassContent
              title="Remove share link?"
              body="The existing link stops working. Anyone who has it will no longer be able to view this conversation."
              action="Remove Link"
              cancel="Cancel"
              onConfirm={() => void handleRevoke()}
            />
          </ConfirmGlass>
        </section>
      ) : (
        <div className="e2-share-create">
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
        <p role="alert" className="e2-error">
          {session.error}
        </p>
      ) : null}
      {revokeError ? (
        <p role="alert" className="e2-error">
          {revokeError}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {session.status}
      </p>
    </>
  );

  return (
    <>
      <span hidden data-glass-mount="share-dialog-glass" />
      {phone ? (
        <DialogGlass open={open} onOpenChange={handleOpenChange}>
          <DialogGlassContent
            size="l"
            back={preview ? "Share Chat" : undefined}
            onBack={preview ? () => setPreview(false) : undefined}
          >
            <DialogGlassTitle>
              {preview ? "Shared Page" : "Share Chat"}
            </DialogGlassTitle>
            {body}
          </DialogGlassContent>
        </DialogGlass>
      ) : (
        <PopoverGlass open={open} onOpenChange={handleOpenChange}>
          <PopoverGlassContent title="Share Chat" width={380}>
            {body}
          </PopoverGlassContent>
        </PopoverGlass>
      )}
    </>
  );
}
