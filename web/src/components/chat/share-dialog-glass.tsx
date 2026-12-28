"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type JSX,
} from "react";

import type { ShareDialog } from "@/components/chat/share-dialog";
import { PublicConversationViewGlass } from "@/components/share/public-conversation-view-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";
import {
  DialogGlass,
  DialogGlassContent,
} from "@/components/ui/dialog-glass";
import {
  sheetTop,
  useGlassMotion,
} from "@/components/ui/glass-overlay-motion";
import {
  PopoverGlass,
  PopoverGlassContent,
} from "@/components/ui/popover-glass";
import {
  SheetGlassPage,
  SheetGlassPages,
  useSheetGlassPages,
} from "@/components/ui/sheet-pages-glass";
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

const SHARE_FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(SHARE_FOCUSABLE)].filter(
    (node) => {
      if (node.getAttribute("aria-hidden") === "true") return false;
      if (node.tabIndex < 0) return false;
      return node.getClientRects().length > 0;
    },
  );
}

function trapShareTab(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== "Tab") return;
  const nodes = focusableIn(root);
  if (nodes.length === 0) {
    event.preventDefault();
    root.focus();
    return;
  }
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !root.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
    return;
  }
  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

// The shared page as it reads to anyone with the link, inside the sheet.
function SharedPreview({ token }: { token: string }): JSX.Element {
  return (
    <div className="e2-shared" data-testid="share-preview">
      <PublicConversationViewGlass token={token} embedded />
      <button
        type="button"
        className="g-btn e2-own"
        onClick={() => window.location.assign("/")}
      >
        Start Your Own Chat
      </button>
    </div>
  );
}

interface SharePhoneLive {
  body: JSX.Element;
  preview: boolean;
  token: string | null;
  // Changes when the sheet's content changes height.
  layoutKey: string;
  onPreviewClose: () => void;
}

const SharePhoneLiveContext = createContext<SharePhoneLive | null>(null);

function SharePhonePages(): JSX.Element {
  const live = useContext(SharePhoneLiveContext);
  const pages = useSheetGlassPages();
  const pushedRef = useRef(false);
  const sawPreviewPageRef = useRef(false);
  const preview = live?.preview ?? false;
  const token = live?.token ?? null;
  const onPreviewClose = live?.onPreviewClose;
  const layoutKey = live?.layoutKey;
  const motion = useGlassMotion();

  // The Share page is as tall as what it holds. The shared page fills the
  // screen.
  useEffect(() => {
    const node = motion?.nodeRef.current;
    if (!motion || !node) return;
    motion.sheet.setSize(pages.depth > 1 ? "l" : "m");
    motion.springRef.current?.to(sheetTop(node));
  }, [layoutKey, motion, pages.depth]);

  useEffect(() => {
    if (preview && token && pages.depth === 1 && !pushedRef.current) {
      pushedRef.current = true;
      pages.push(
        <SheetGlassPage title="Shared Page">
          <SharedPreview token={token} />
        </SheetGlassPage>,
      );
    }
    if (!preview) {
      pushedRef.current = false;
      sawPreviewPageRef.current = false;
    }
  }, [pages, preview, token]);

  useEffect(() => {
    if (!onPreviewClose) return;
    if (pages.depth > 1) sawPreviewPageRef.current = true;
    if (sawPreviewPageRef.current && pages.depth === 1) {
      sawPreviewPageRef.current = false;
      pushedRef.current = false;
      onPreviewClose();
    }
  }, [onPreviewClose, pages.depth]);

  // The sheet measures its pane's children, so their margins go inside one.
  return <div className="e2-measure">{live?.body ?? null}</div>;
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
  // Read by a request that settles after the conversation has changed.
  const conversationRef = useRef(conversationId);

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

  useLayoutEffect(() => {
    conversationRef.current = conversationId;
  });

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
    if (!open || phone) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      if (document.querySelector('[data-slot="confirm-content"]')) return;
      const popup = sharePopover();
      if (!popup) return;
      trapShareTab(event, popup);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, phone]);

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

  const handleOpenChange = (next: boolean, details: { cancel: () => void }) => {
    if (!next) {
      // The link is still public until the request answers, and a failure has
      // to be shown here.
      if (revoking) {
        details.cancel();
        return;
      }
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
      if (conversationRef.current === targetId) {
        setRevokeError(messageForError(cause));
        setRevokeOpen(true);
      }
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
  const body = (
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
                className="g-field e2-link"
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
          <ConfirmGlass
            open={revokeOpen}
            onOpenChange={(next) => {
              setRevokeOpen(next);
              if (!next) setRevokeError(null);
            }}
          >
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
            >
              {revokeError ? (
                <p role="alert" className="e2-error e2-conf-error">
                  {revokeError}
                </p>
              ) : null}
            </ConfirmGlassContent>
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
      <p role="status" className="sr-only">
        {session.status}
      </p>
    </>
  );

  return (
    <>
      <span hidden data-glass-mount="share-dialog-glass" />
      {phone ? (
        <SharePhoneLiveContext.Provider
          value={{
            body,
            preview,
            token,
            layoutKey: `${shareUrl ?? ""}|${session.error ?? ""}`,
            onPreviewClose: () => setPreview(false),
          }}
        >
          <DialogGlass open={open} onOpenChange={handleOpenChange}>
            <DialogGlassContent>
              <SheetGlassPages>
                <SheetGlassPage title="Share Chat">
                  <SharePhonePages />
                </SheetGlassPage>
              </SheetGlassPages>
            </DialogGlassContent>
          </DialogGlass>
        </SharePhoneLiveContext.Provider>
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
