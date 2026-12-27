"use client";

import {
  useEffect,
  useState,
  type JSX,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import {
  CloudOff,
  FileText,
  Image as ImageIcon,
  Link2Off,
  Moon,
  Sun,
} from "lucide-react";

import {
  AgenticAssistantPartsGlass,
} from "@/components/chat/agentic-assistant-parts-glass";
import { useSourcesFromParts } from "@/components/chat/agentic-assistant-parts";
import { PublicAttributionRowGlass } from "@/components/share/public-attribution-row-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { ApiError, fetchPublicConversation } from "@/lib/apiClient";
import { PRODUCT_NAME } from "@/lib/brand";
import { formatAttachmentSize } from "@/lib/format-attachment-size";
import type {
  AttachmentPart,
  PublicConversation,
  PublicMessage,
} from "@/lib/types";

import "@/components/share/full-pages-glass.css";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; conversation: PublicConversation }
  | { kind: "unavailable" }
  | { kind: "error" };

const THEME_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

function PublicLockupGlass(): JSX.Element {
  return (
    <Link href="/" className="fp-lock" aria-label="Glassbell home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="fp-lock-light"
        src="/brand/lockup-light.svg"
        alt=""
        height={24}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="fp-lock-dark"
        src="/brand/lockup-dark.svg"
        alt=""
        height={24}
      />
    </Link>
  );
}

function PublicThemeButtonGlass(): JSX.Element {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";

  return (
    <MenuGlass>
      <MenuGlassTrigger
        render={
          <IconButtonGlass label="Change theme">
            {mounted ? (
              dark ? (
                <Sun aria-hidden size={22} />
              ) : (
                <Moon aria-hidden size={22} />
              )
            ) : (
              <span aria-hidden className="size-[22px]" />
            )}
          </IconButtonGlass>
        }
      />
      <MenuGlassContent width={180}>
        <MenuGlassRadioGroup
          value={theme ?? "system"}
          onValueChange={(value) => {
            if (value === "light" || value === "dark" || value === "system") {
              setTheme(value);
            }
          }}
        >
          {THEME_OPTIONS.map((option) => (
            <MenuGlassRadioItem key={option.value} value={option.value}>
              {option.label}
            </MenuGlassRadioItem>
          ))}
        </MenuGlassRadioGroup>
      </MenuGlassContent>
    </MenuGlass>
  );
}

function PublicHeaderGlass({
  label,
  action,
}: {
  label: string;
  action?: ReactNode;
}): JSX.Element {
  return (
    <header className="fp-head">
      <PublicLockupGlass />
      {label ? <b className="fp-head-label">{label}</b> : null}
      <span className="fp-head-gap" />
      <PublicThemeButtonGlass />
      {action}
    </header>
  );
}

function OwnChatButtonGlass(): JSX.Element {
  return (
    <ButtonGlass
      nativeButton={false}
      render={<Link href="/" />}
      variant="primary"
      size="sm"
    >
      <span className="fp-own-wide">Start Your Own Chat</span>
      <span className="fp-own-phone">New Chat</span>
    </ButtonGlass>
  );
}

export function PublicConversationViewGlass({
  token,
}: {
  token: string;
}): JSX.Element {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (attempt > 0) setState({ kind: "loading" });
    void (async () => {
      try {
        const conversation = await fetchPublicConversation(
          token,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setState({ kind: "ready", conversation });
      } catch (cause) {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiError && cause.status === 404) {
          setState({ kind: "unavailable" });
          return;
        }
        setState({ kind: "error" });
      }
    })();
    return () => controller.abort();
  }, [token, attempt]);

  useEffect(() => {
    if (state.kind === "ready" && state.conversation.title) {
      document.title = `${state.conversation.title} · ${PRODUCT_NAME}`;
    }
  }, [state]);

  return (
    <div className="fp-page" data-glass-mount="public-conversation-view-glass">
      <div className="fp-scroll">
        <PublicHeaderGlass label="Shared Chat" action={<OwnChatButtonGlass />} />
        {state.kind === "loading" ? <ShareLoadingGlass /> : null}
        {state.kind === "unavailable" ? <UnavailableGlass /> : null}
        {state.kind === "error" ? (
          <ShareErrorGlass onRetry={() => setAttempt((n) => n + 1)} />
        ) : null}
        {state.kind === "ready" ? (
          <ConversationBodyGlass conversation={state.conversation} />
        ) : null}
      </div>
    </div>
  );
}

function ConversationBodyGlass({
  conversation,
}: {
  conversation: PublicConversation;
}): JSX.Element {
  return (
    <main className="fp-col">
      <h1 className="t-t1 fp-title" data-testid="public-conversation-title">
        {conversation.title}
      </h1>
      <p className="t-fn fp-lead">A read-only shared conversation.</p>
      {conversation.messages.length === 0 ? (
        <p className="t-bd fp-empty-copy">
          This conversation has no messages yet.
        </p>
      ) : (
        <ol className="fp-thread">
          {conversation.messages.map((message) => (
            <li key={message.id}>
              <PublicMessageGlass message={message} />
            </li>
          ))}
        </ol>
      )}
      <p className="t-fn fp-disc">
        Glassbell is an AI assistant and can make mistakes. Check important
        information.
      </p>
    </main>
  );
}

function PublicAttachmentChipsGlass({
  attachments,
}: {
  attachments: AttachmentPart[];
}): JSX.Element | null {
  if (attachments.length === 0) return null;
  return (
    <div className="fp-attach">
      {attachments.map((attachment) => (
        <span
          key={attachment.id}
          className="fp-attach-chip"
          aria-label={`${attachment.name}, ${attachment.mediaType}, ${formatAttachmentSize(attachment.sizeBytes)}`}
        >
          {attachment.mediaType === "image" ? (
            <ImageIcon aria-hidden className="size-3.5 shrink-0" />
          ) : (
            <FileText aria-hidden className="size-3.5 shrink-0" />
          )}
          <span>{attachment.name}</span>
          <span className="sec">{attachment.mediaType}</span>
          <span className="sec">
            {formatAttachmentSize(attachment.sizeBytes)}
          </span>
        </span>
      ))}
    </div>
  );
}

function PublicMessageGlass({
  message,
}: {
  message: PublicMessage;
}): JSX.Element {
  const { sourcesPanelRef, sourceItems } = useSourcesFromParts(message.parts);

  if (message.role === "user") {
    const text = message.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n\n");
    const attachments = message.parts.filter(
      (part): part is AttachmentPart => part.type === "attachment",
    );
    return (
      <div className="fp-user" role="article" aria-label="User message">
        <div data-testid="public-user-message" className="fp-bubble t-bd">
          {text ? <div>{text}</div> : null}
          <PublicAttachmentChipsGlass attachments={attachments} />
        </div>
      </div>
    );
  }

  if (message.role === "assistant") {
    return (
      <div
        className="fp-answer"
        role="article"
        aria-label="Assistant message"
        data-testid="public-assistant-message"
        onClick={(event) => {
          const marker = (event.target as HTMLElement).closest(
            '[data-testid="citation-marker"]',
          );
          if (!(marker instanceof HTMLElement)) return;
          const id = marker.getAttribute("data-citation-id");
          if (!id) return;
          const focusCard = (attempt: number) => {
            const card = document.querySelector(
              `[data-testid="source-card"][data-source-id="${id}"]`,
            );
            if (card instanceof HTMLElement) {
              if (!card.hasAttribute("tabindex")) card.tabIndex = -1;
              card.focus();
              return;
            }
            if (attempt < 12) {
              window.requestAnimationFrame(() => focusCard(attempt + 1));
            }
          };
          window.requestAnimationFrame(() => focusCard(0));
        }}
      >
        <AgenticAssistantPartsGlass
          parts={message.parts}
          sourcesPanelRef={sourcesPanelRef}
          sourceItems={sourceItems}
          answerTestId="public-assistant-answer"
          showEmptyFallback={message.status === "done"}
          status={message.status}
        />
        {message.status === "error" ? (
          <p className="fp-failed" data-testid="public-failed-state">
            Failed
          </p>
        ) : null}
        {message.attribution ? (
          <PublicAttributionRowGlass attribution={message.attribution} />
        ) : null}
      </div>
    );
  }

  const exhaustive: never = message.role;
  return exhaustive;
}

function ShareLoadingGlass(): JSX.Element {
  return (
    <main className="fp-col">
      <p className="sr-only" role="status">
        Loading chat
      </p>
      <div className="fp-skel" aria-hidden="true">
        <div className="fp-skel-user">
          <SkeletonGlass
            width="56%"
            height={44}
            announce={false}
            style={{ borderRadius: 22 }}
          />
        </div>
        <SkeletonGlass width="94%" height={12} announce={false} />
        <SkeletonGlass width="88%" height={12} announce={false} />
        <SkeletonGlass width="97%" height={12} announce={false} />
        <SkeletonGlass width="62%" height={12} announce={false} />
        <SkeletonGlass width="42%" height={16} announce={false} />
        <SkeletonGlass width="96%" height={12} announce={false} />
        <SkeletonGlass width="90%" height={12} announce={false} />
        <SkeletonGlass width="74%" height={12} announce={false} />
      </div>
    </main>
  );
}

function UnavailableGlass(): JSX.Element {
  return (
    <main className="fp-msg" data-testid="public-unavailable">
      <span className="sec">
        <Link2Off aria-hidden size={24} />
      </span>
      <h1 className="t-t2">This Shared Conversation Is No Longer Available</h1>
      <p className="t-bd sec">
        The link may have been revoked, or it never existed. Ask whoever shared
        it for an up-to-date link.
      </p>
    </main>
  );
}

function ShareErrorGlass({ onRetry }: { onRetry: () => void }): JSX.Element {
  return (
    <main className="fp-msg">
      <span className="sec">
        <CloudOff aria-hidden size={24} />
      </span>
      <h1 className="t-t2">Couldn&apos;t Load This Conversation</h1>
      <p className="t-bd sec">
        Something went wrong reaching the server. Check your connection and try
        again.
      </p>
      <ButtonGlass type="button" variant="primary" onClick={onRetry}>
        Try Again
      </ButtonGlass>
    </main>
  );
}
