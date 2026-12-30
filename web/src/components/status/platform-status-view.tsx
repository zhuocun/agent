"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, RotateCw, TriangleAlert } from "lucide-react";

import { ThemeToggle } from "@/components/chat/theme-toggle";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { fetchPlatformStatus } from "@/lib/apiClient";
import { GLASSBELL_RELEASED, homeAriaLabelFor } from "@/lib/brand";
import type { PlatformStatus } from "@/lib/types";

// Public status page. A calm operational/degraded summary fetched
// client-side from the PUBLIC `/api/status` route (no auth). Mirrors the
// structure of the public share view: a server-component shell owns metadata,
// this client component owns the live fetch + states.

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; status: PlatformStatus }
  | { kind: "error" };

const TIME_FMT = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return TIME_FMT.format(parsed);
}

export function PlatformStatusView({
  initialRequest,
  waiting = false,
}: {
  // A request already in flight for the first load. Null means wait: another
  // view may be about to take this page.
  initialRequest?: Promise<PlatformStatus> | null;
  // The glass page may still replace this one. public/glass.css then draws the
  // glass page's waiting state over these elements.
  waiting?: boolean;
}) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (initialRequest === null) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (attempt > 0) setState({ kind: "loading" });
    void (async () => {
      try {
        const status = await ((attempt === 0 && initialRequest) ||
          fetchPlatformStatus(controller.signal));
        if (controller.signal.aborted) return;
        setState({ kind: "ready", status });
      } catch {
        if (controller.signal.aborted) return;
        setState({ kind: "error" });
      }
    })();
    return () => controller.abort();
  }, [attempt, initialRequest]);

  return (
    <div
      className="relative flex min-h-dvh flex-col bg-background text-foreground"
      data-glass-wait={waiting ? "" : undefined}
    >
      <StatusHeader />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pt-[calc(env(safe-area-inset-top)+4rem)] pb-16 md:pt-[calc(env(safe-area-inset-top)+5.5rem)]">
        {state.kind === "loading" ? <LoadingState waiting={waiting} /> : null}
        {state.kind === "error" ? (
          <ErrorState onRetry={() => setAttempt((n) => n + 1)} />
        ) : null}
        {state.kind === "ready" ? <StatusBody status={state.status} /> : null}
      </main>
    </div>
  );
}

function StatusHeader() {
  return (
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
          · status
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
          Back to chat
        </Button>
      </div>
    </header>
  );
}

function StatusBody({ status }: { status: PlatformStatus }) {
  const degraded = status.status === "degraded";
  const windowMinutes = Math.round(status.windowSeconds / 60);
  return (
    <div className="flex flex-1 flex-col" data-testid="platform-status">
      <div
        className="glass-clear flex items-start gap-4 rounded-3xl px-5 py-6"
        data-status={status.status}
      >
        {degraded ? (
          <TriangleAlert
            aria-hidden
            className="mt-0.5 size-8 shrink-0 text-warning-text"
          />
        ) : (
          <CheckCircle2
            aria-hidden
            className="mt-0.5 size-8 shrink-0 text-success"
          />
        )}
        <div className="min-w-0 space-y-1">
          <h1 className="text-balance text-2xl font-semibold tracking-tight">
            {degraded
              ? "Some requests are failing"
              : "All systems operational"}
          </h1>
          <p className="ui-body text-muted-foreground">
            {degraded
              ? "We're seeing an elevated error rate on recent requests. You may hit failures or retries — we're on it."
              : "Recent requests are completing normally. There are no known platform issues right now."}
          </p>
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-4 ui-body sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Time window</dt>
          <dd className="mt-0.5 font-medium tabular-nums">
            last {windowMinutes} min
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Recent requests</dt>
          <dd className="mt-0.5 font-medium tabular-nums">
            {status.sampleSize.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Errors</dt>
          <dd className="mt-0.5 font-medium tabular-nums">
            {status.errorCount.toLocaleString()}
          </dd>
        </div>
      </dl>

      <p className="mt-6 ui-caption text-muted-foreground">
        Updated {formatTimestamp(status.updatedAt)}. This page reflects
        platform-wide health derived from recent traffic, not your individual
        account.
      </p>
    </div>
  );
}

function LoadingState({ waiting }: { waiting: boolean }) {
  return (
    <div
      className="glass-wait-status flex flex-1 items-center justify-center py-24 text-muted-foreground"
      role="status"
    >
      <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden />
      <span className="sr-only">Loading platform status…</span>
      {waiting ? (
        <div className="glass-wait-bars hidden" aria-hidden="true">
          {/* One child, so the column's gap does not push the card down. */}
          <div>
            <div className="glass-wait-hero status-wait-hero">
              <span className="sk" style={{ width: 24, height: 24 }} />
              <span className="sk" style={{ width: "calc(var(--t1) * 11.7)", height: 28 }} />
              <div className="status-wait-lines">
                <span className="sk" style={{ width: "100%", height: 16 }} />
                <span className="sk" style={{ width: "92%", height: 16 }} />
                <span className="sk" style={{ width: "60%", height: 16 }} />
              </div>
            </div>
            <span
              className="sk"
              style={{
                width: "100%",
                height: "var(--status-card-h)",
                borderRadius: "var(--status-card-r)",
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-24 text-center">
      <div className="space-y-1.5">
        <h1 className="text-lg font-semibold tracking-tight">
          Couldn&apos;t load platform status
        </h1>
        <p className="mx-auto max-w-sm ui-body text-muted-foreground">
          Something went wrong reaching the server. Check your connection and
          try again.
        </p>
      </div>
      <Button
        type="button"
        variant="secondary"
        onClick={onRetry}
        className="h-10 rounded-full px-4 ui-list-row"
      >
        <RotateCw aria-hidden className="size-4" />
        <span>Try again</span>
      </Button>
    </div>
  );
}
