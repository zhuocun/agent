"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Image as ImageIcon, Loader2, MessageSquareText, RotateCw } from "lucide-react";

import {
  AgenticAssistantParts,
  useSourcesFromParts,
} from "@/components/chat/agentic-assistant-parts";
import { ThemeToggle } from "@/components/chat/theme-toggle";
import { PublicAttributionRow } from "@/components/share/public-attribution-row";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { ApiError, fetchPublicConversation } from "@/lib/apiClient";
import {
  GLASSBELL_RELEASED,
  PRODUCT_NAME,
  homeAriaLabelFor,
} from "@/lib/brand";
import { formatAttachmentSize } from "@/lib/format-attachment-size";
import type {
  AttachmentPart,
  PublicConversation,
  PublicMessage,
} from "@/lib/types";

// Read-only public-by-link snapshot. NO composer, NO sidebar, NO message
// actions (copy/regenerate/feedback), NO edit — anyone with the link reads a
// static conversation. It reuses the SAME rendering primitives as the private
// thread (MarkdownRenderer for text/answers, ReasoningPanel for reasoning) so
// shared markdown/code/reasoning behaviour stays identical; the only divergence
// is attribution, which is rendered cost-free via PublicAttributionRow because
// the public contract structurally carries no cost (web/src/lib/types.ts).
//
// Fetch is CLIENT-side via the same apiClient the rest of the app uses, which
// routes through the FE `/api/*` rewrite. That keeps one wire path and one
// error envelope, and avoids resolving the BE origin server-side (the apiClient
// reads NEXT_PUBLIC_API_BASE_URL, a browser-inlined value). A 404 (unknown or
// revoked token) maps to a friendly "no longer available" empty state.

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; conversation: PublicConversation }
  | { kind: "unavailable" }
  | { kind: "error" };

export function PublicConversationView({
  token,
  AttributionComponent = PublicAttributionRow,
  AgenticPartsComponent = AgenticAssistantParts,
  initialRequest,
  waiting = false,
}: {
  token: string;
  // A request already in flight for the first load. Null means wait: another
  // view may be about to take this page.
  initialRequest?: Promise<PublicConversation> | null;
  // The glass page may still replace this one. public/glass.css then draws the
  // glass page's waiting state over these elements.
  waiting?: boolean;
  AttributionComponent?: typeof PublicAttributionRow;
  AgenticPartsComponent?: typeof AgenticAssistantParts;
}) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  // Bumped by the error-state "Try again" button to re-run the fetch effect.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (initialRequest === null) return;
    const controller = new AbortController();
    // Re-running via the retry button resets the view to the loading spinner;
    // the initial mount is already in `loading`, so only retries need this.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (attempt > 0) setState({ kind: "loading" });
    // No synchronous setState here: `loading` is the initial state, and the
    // page never swaps tokens in place (each /share/{token} is its own mount),
    // so resetting to loading on token change isn't needed. State only moves
    // forward from inside the async callback below.
    void (async () => {
      try {
        const conversation = await ((attempt === 0 && initialRequest) ||
          fetchPublicConversation(token, controller.signal));
        if (controller.signal.aborted) return;
        setState({ kind: "ready", conversation });
      } catch (cause) {
        if (controller.signal.aborted) return;
        // 404 == unknown/revoked token — the expected "gone" path, not a crash.
        if (cause instanceof ApiError && cause.status === 404) {
          setState({ kind: "unavailable" });
          return;
        }
        setState({ kind: "error" });
      }
    })();
    return () => controller.abort();
  }, [token, attempt, initialRequest]);

  // Reflect the conversation title in the tab once it loads. The server page
  // ships sensible static metadata; this is a low-churn enhancement that avoids
  // a server-side BE fetch for a title.
  useEffect(() => {
    if (state.kind === "ready" && state.conversation.title) {
      document.title = `${state.conversation.title} · ${PRODUCT_NAME}`;
    }
  }, [state]);

  return (
    <div
      className="relative flex min-h-dvh flex-col bg-background text-foreground"
      data-share-wait={waiting ? "" : undefined}
    >
      <PublicHeader />
      <main className="chat-column mx-auto flex w-full flex-1 flex-col px-4 pt-[calc(env(safe-area-inset-top)+4rem)] pb-16 md:pt-[calc(env(safe-area-inset-top)+5.5rem)]">
        {state.kind === "loading" ? <LoadingState waiting={waiting} /> : null}
        {state.kind === "unavailable" ? <UnavailableState /> : null}
        {state.kind === "error" ? (
          <ErrorState onRetry={() => setAttempt((n) => n + 1)} />
        ) : null}
        {state.kind === "ready" ? (
          <ConversationBody
            conversation={state.conversation}
            AttributionComponent={AttributionComponent}
            AgenticPartsComponent={AgenticPartsComponent}
          />
        ) : null}
      </main>
    </div>
  );
}

function PublicHeader() {
  return (
    // Mirrors the private top chrome (chat-thread.tsx): a light from-background
    // color gradient carries status-bar-text legibility AND is the fallback
    // separation when blur is gated, while a masked `chrome-frost` layer does
    // the refractive blur over scrolling messages. The frost drops to nothing
    // under prefers-reduced-transparency / no-backdrop-filter (see globals.css),
    // leaving the opaque-enough gradient so the title + buttons never render
    // over bare scrolling text.
    <header className="fixed inset-x-0 top-0 z-30 flex h-[46px] items-center gap-2 bg-gradient-to-b from-background/70 via-background/30 to-background/0 px-[max(env(safe-area-inset-left),1.25rem)] pr-[max(env(safe-area-inset-right),1.25rem)] pt-[env(safe-area-inset-top)] md:h-16">
      <div
        aria-hidden
        className="chrome-frost pointer-events-none absolute inset-0 -z-10"
        style={{
          maskImage: "linear-gradient(to bottom, black, transparent)",
          WebkitMaskImage: "linear-gradient(to bottom, black, transparent)",
        }}
      />
      <Link
        href="/"
        className="flex items-center gap-2 rounded-sm font-medium text-foreground outline-none [@media(hover:none)]:min-h-11 focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
        aria-label={homeAriaLabelFor(GLASSBELL_RELEASED)}
      >
        <Brand
          variant="lockup"
          className="text-base font-semibold tracking-tight"
        />
        <span className="hidden ui-body text-muted-foreground sm:inline">
          · shared chat
        </span>
      </Link>
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <Button
          nativeButton={false}
          render={<Link href="/" />}
          variant="outline"
          className="h-9 rounded-full border-brand/25 bg-brand/10 px-3.5 ui-list-row text-foreground hover:bg-brand/15 [@media(hover:none)]:h-11"
        >
          Start your own chat
        </Button>
      </div>
    </header>
  );
}

function ConversationBody({
  conversation,
  AttributionComponent,
  AgenticPartsComponent,
}: {
  conversation: PublicConversation;
  AttributionComponent: typeof PublicAttributionRow;
  AgenticPartsComponent: typeof AgenticAssistantParts;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="mb-6 space-y-1">
        <h1
          className="text-balance text-2xl font-semibold tracking-tight"
          data-testid="public-conversation-title"
        >
          {conversation.title}
        </h1>
        <p className="ui-body text-muted-foreground">
          A read-only shared conversation.
        </p>
      </div>

      {conversation.messages.length === 0 ? (
        <p className="ui-body text-muted-foreground">
          This conversation has no messages yet.
        </p>
      ) : (
        <ol className="flex list-none flex-col gap-6">
          {conversation.messages.map((message) => (
            <li key={message.id} className="min-w-0 list-none">
              <PublicMessageItem
                message={message}
                AttributionComponent={AttributionComponent}
                AgenticPartsComponent={AgenticPartsComponent}
              />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function PublicAttachmentChips({
  attachments,
}: {
  attachments: AttachmentPart[];
}) {
  if (attachments.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {attachments.map((attachment) => (
        <span
          key={attachment.id}
          className="inline-flex h-8 max-w-full items-center gap-2 rounded-full bg-background/45 px-3 ui-caption leading-none text-foreground shadow-[inset_0_0_0_1px_var(--glass-border)]"
          aria-label={`${attachment.name}, ${attachment.mediaType}, ${formatAttachmentSize(attachment.sizeBytes)}`}
        >
          {attachment.mediaType === "image" ? (
            <ImageIcon aria-hidden className="size-3.5 shrink-0" />
          ) : (
            <FileText aria-hidden className="size-3.5 shrink-0" />
          )}
          <span className="min-w-0 max-w-[12rem] truncate">{attachment.name}</span>
          <span className="shrink-0 text-muted-foreground">
            {attachment.mediaType}
          </span>
          <span className="shrink-0 text-muted-foreground">
            {formatAttachmentSize(attachment.sizeBytes)}
          </span>
        </span>
      ))}
    </div>
  );
}

function PublicMessageItem({
  message,
  AttributionComponent,
  AgenticPartsComponent,
}: {
  message: PublicMessage;
  AttributionComponent: typeof PublicAttributionRow;
  AgenticPartsComponent: typeof AgenticAssistantParts;
}) {
  const AttributionView = AttributionComponent;
  const AgenticView = AgenticPartsComponent;
  const { sourcesPanelRef, sourceItems } = useSourcesFromParts(message.parts);

  if (message.role === "user") {
    const text = message.parts
      .filter((p) => p.type === "text")
      .map((p) => p.text)
      .join("\n\n");
    const attachments = message.parts.filter(
      (p): p is AttachmentPart => p.type === "attachment",
    );
    return (
      <div
        className="flex flex-col items-end"
        role="article"
        aria-label="User message"
      >
        <div
          data-testid="public-user-message"
          className="max-w-[85%] space-y-3 rounded-3xl bg-brand-muted px-5 py-3 text-[1.0625rem] leading-7 text-foreground md:text-[0.9375rem]"
        >
          {text ? (
            <div className="whitespace-pre-wrap break-words">{text}</div>
          ) : null}
          <PublicAttachmentChips attachments={attachments} />
        </div>
      </div>
    );
  }

  // Assistant (and any system) turns: render reasoning + text parts with the
  // same primitives as the private thread (including the ungrounded honesty
  // marker, which AgenticAssistantParts owns), then a cost-free attribution
  // byline.
  return (
    <div
      className="space-y-3 break-words text-foreground"
      role="article"
      aria-label="Assistant message"
      data-testid="public-assistant-message"
    >
      <AgenticView
        parts={message.parts}
        sourcesPanelRef={sourcesPanelRef}
        sourceItems={sourceItems}
        answerTestId="public-assistant-answer"
        // Only claim "finished without a written reply" when the turn is
        // explicitly done. Unknown/missing status must not fake completion —
        // e.g. a stopped/paused legacy turn should stay silent, not dead-end.
        showEmptyFallback={message.status === "done"}
        status={message.status}
      />

      {message.status === "error" ? (
        <p
          className="ui-caption text-muted-foreground"
          data-testid="public-failed-state"
        >
          Failed
        </p>
      ) : null}

      {message.attribution ? (
        <div className="pt-1">
          <AttributionView attribution={message.attribution} />
        </div>
      ) : null}
    </div>
  );
}

// The grey bars of the glass share view's loading state: one question and two
// paragraphs.
const WAIT_BARS = [
  ["94%", 12],
  ["88%", 12],
  ["97%", 12],
  ["62%", 12],
  ["42%", 16],
  ["96%", 12],
  ["90%", 12],
  ["74%", 12],
] as const;

function LoadingState({ waiting }: { waiting: boolean }) {
  return (
    <div
      className="share-wait-status flex flex-1 items-center justify-center py-24 text-muted-foreground"
      role="status"
    >
      <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden />
      <span className="sr-only">Loading shared conversation…</span>
      {waiting ? (
        <div className="share-wait-bars hidden" aria-hidden="true">
          <div className="share-wait-user">
            <span className="sk" style={{ width: "56%", height: 44 }} />
          </div>
          {WAIT_BARS.map(([width, height], index) => (
            <span key={index} className="sk" style={{ width, height }} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function UnavailableState() {
  return (
    <EmptyState
      title="This shared conversation is no longer available"
      body="The link may have been revoked, or it never existed. Ask whoever shared it for an up-to-date link."
    />
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      title="Couldn't load this conversation"
      body="Something went wrong reaching the server. Check your connection and try again."
      onRetry={onRetry}
    />
  );
}

function EmptyState({
  title,
  body,
  onRetry,
}: {
  title: string;
  body: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-4 py-24 text-center"
      data-testid="public-unavailable"
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <MessageSquareText className="size-6" aria-hidden />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        <p className="mx-auto max-w-sm ui-body text-muted-foreground">{body}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onRetry ? (
          <Button
            type="button"
            variant="secondary"
            onClick={onRetry}
            className="h-10 rounded-full px-4 ui-list-row [@media(hover:none)]:h-11"
          >
            <RotateCw aria-hidden className="size-4" />
            <span>Try again</span>
          </Button>
        ) : null}
        <Button
          nativeButton={false}
          render={<Link href="/" />}
          className="h-10 rounded-full px-4 ui-list-row [@media(hover:none)]:h-11"
        >
          Start your own chat
        </Button>
      </div>
    </div>
  );
}
