"use client";

import { useEffect, useState, type JSX } from "react";
import Link from "next/link";
import { CircleCheck, CloudOff, TriangleAlert } from "lucide-react";

import { PublicPageHeaderGlass } from "@/components/share/public-page-header-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { fetchPlatformStatus } from "@/lib/apiClient";
import type { PlatformStatus } from "@/lib/types";

import "@/components/share/full-pages-glass.css";

export type StatusResult =
  | { kind: "ready"; status: PlatformStatus }
  | { kind: "error" };

type LoadState = { kind: "loading" } | StatusResult;

const TIME_FMT = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return TIME_FMT.format(parsed);
}

export function PlatformStatusViewGlass({
  initialResult,
}: {
  // The first load, when the caller has already made it.
  initialResult?: StatusResult;
}): JSX.Element {
  const [state, setState] = useState<LoadState>(
    initialResult ?? { kind: "loading" },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (attempt === 0 && initialResult) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (attempt > 0) setState({ kind: "loading" });
    void (async () => {
      try {
        const status = await fetchPlatformStatus(controller.signal);
        if (controller.signal.aborted) return;
        setState({ kind: "ready", status });
      } catch {
        if (controller.signal.aborted) return;
        setState({ kind: "error" });
      }
    })();
    return () => controller.abort();
  }, [attempt, initialResult]);

  return (
    <div className="fp-page" data-glass-mount="platform-status-view-glass">
      <div className="fp-scroll">
        <PublicPageHeaderGlass label="Status" />
        {state.kind === "loading" ? <StatusLoadingGlass /> : null}
        {state.kind === "error" ? (
          <StatusErrorGlass onRetry={() => setAttempt((n) => n + 1)} />
        ) : null}
        {state.kind === "ready" ? (
          <StatusBodyGlass status={state.status} />
        ) : null}
      </div>
    </div>
  );
}

function StatusBodyGlass({ status }: { status: PlatformStatus }): JSX.Element {
  const degraded = status.status === "degraded";
  const windowMinutes = Math.round(status.windowSeconds / 60);
  return (
    <main className="fp-col">
      <div
        className="fp-status-hero"
        data-testid="platform-status"
        data-status={status.status}
      >
        <span className={degraded ? "org" : "grn"}>
          {degraded ? (
            <TriangleAlert aria-hidden size={24} />
          ) : (
            <CircleCheck aria-hidden size={24} />
          )}
        </span>
        <h1 className="t-t1">
          {degraded ? "Some Requests Are Failing" : "All Systems Operational"}
        </h1>
        <p className="t-bd sec">
          {degraded
            ? "We're seeing an elevated error rate on recent requests. You may hit failures or retries. We're on it."
            : "Recent requests are completing normally. There are no known platform issues right now."}
        </p>
      </div>
      <CardGlass className="fp-status-card">
        <CardRowGlass>
          <span className="fp-row-label">Time Window</span>
          <span className="fp-row-value">Last {windowMinutes} minutes</span>
        </CardRowGlass>
        <CardRowGlass>
          <span className="fp-row-label">Recent Requests</span>
          <span className="fp-row-value">
            {status.sampleSize.toLocaleString()}
          </span>
        </CardRowGlass>
        <CardRowGlass>
          <span className="fp-row-label">Errors</span>
          <span className="fp-row-value">
            {status.errorCount.toLocaleString()}
          </span>
        </CardRowGlass>
      </CardGlass>
      <p className="fp-status-note">
        Updated {formatTimestamp(status.updatedAt)}. This page reflects
        platform-wide health derived from recent traffic, not your individual
        account.
      </p>
      <div className="fp-status-back">
        <ButtonGlass nativeButton={false} render={<Link href="/" />}>
          Back to Chat
        </ButtonGlass>
      </div>
    </main>
  );
}

function StatusLoadingGlass(): JSX.Element {
  return (
    <main className="fp-col">
      <p className="fp-sr" role="status">
        Loading platform status
      </p>
      <div className="fp-skel" aria-hidden="true">
        {/* One child, so the column's gap does not push the card down. */}
        <div>
          <div className="fp-status-hero status-wait-hero">
            <SkeletonGlass width={24} height={24} announce={false} />
            <SkeletonGlass
              width="calc(var(--t1) * 11.7)"
              height={28}
              announce={false}
            />
            <div className="status-wait-lines">
              <SkeletonGlass width="100%" height={16} announce={false} />
              <SkeletonGlass width="92%" height={16} announce={false} />
              <SkeletonGlass width="60%" height={16} announce={false} />
            </div>
          </div>
          <SkeletonGlass
            width="100%"
            announce={false}
            style={{
              height: "var(--status-card-h)",
              borderRadius: "var(--status-card-r)",
            }}
          />
        </div>
      </div>
    </main>
  );
}

function StatusErrorGlass({ onRetry }: { onRetry: () => void }): JSX.Element {
  return (
    <main className="fp-msg">
      <span className="sec">
        <CloudOff aria-hidden size={24} />
      </span>
      <h1 className="t-t2">Couldn&apos;t Load Platform Status</h1>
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
