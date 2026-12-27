"use client";

import { useEffect, useState, type JSX, type ReactNode } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { CircleCheck, CloudOff, Moon, Sun, TriangleAlert } from "lucide-react";

import { ButtonGlass } from "@/components/ui/button-glass";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassRadioGroup,
  MenuGlassRadioItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { fetchPlatformStatus } from "@/lib/apiClient";
import type { PlatformStatus } from "@/lib/types";

import "@/components/share/full-pages-glass.css";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; status: PlatformStatus }
  | { kind: "error" };

const TIME_FMT = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const THEME_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return TIME_FMT.format(parsed);
}

function StatusLockupGlass(): JSX.Element {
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

function StatusThemeButtonGlass(): JSX.Element {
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

function StatusHeaderGlass({
  label,
  action,
}: {
  label: string;
  action?: ReactNode;
}): JSX.Element {
  return (
    <header className="fp-head">
      <StatusLockupGlass />
      {label ? <b className="fp-head-label">{label}</b> : null}
      <span className="fp-head-gap" />
      <StatusThemeButtonGlass />
      {action}
    </header>
  );
}

export function PlatformStatusViewGlass(): JSX.Element {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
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
  }, [attempt]);

  return (
    <div className="fp-page" data-glass-mount="platform-status-view-glass">
      <div className="fp-scroll">
        <StatusHeaderGlass label="Status" />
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
      <p className="sr-only" role="status">
        Loading platform status
      </p>
      <div className="fp-skel" aria-hidden="true">
        <div className="fp-status-hero">
          <SkeletonGlass width={24} height={24} announce={false} />
          <SkeletonGlass width="62%" height={28} announce={false} />
          <SkeletonGlass width="80%" height={16} announce={false} />
        </div>
        <SkeletonGlass width="100%" height={156} announce={false} />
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
