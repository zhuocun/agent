"use client";

import { useEffect, useState, type JSX } from "react";
import Link from "next/link";
import { TriangleAlert, X } from "lucide-react";

import { NoticeGlass } from "@/components/chat/notice-glass";
import { fetchPlatformStatus } from "@/lib/apiClient";
import { useNoticeWidth } from "@/lib/glass-chrome";
import { cn } from "@/lib/utils";

export interface DegradedStatusBannerGlassProps {
  className?: string;
  onActiveChange?: (active: boolean) => void;
}

const POLL_INTERVAL_MS = 60_000;
const TEXT = "Some requests may fail.";

export function DegradedStatusBannerGlass({
  className,
  onActiveChange,
}: DegradedStatusBannerGlassProps): JSX.Element | null {
  const [degraded, setDegraded] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const active = degraded && !dismissed;
  const width = useNoticeWidth(TEXT, true);

  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const poll = async (): Promise<void> => {
      try {
        const status = await fetchPlatformStatus(controller.signal);
        if (cancelled) return;
        setDegraded(status.status === "degraded");
      } catch {
        // A failed status check is not itself an incident signal.
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(id);
    };
  }, []);

  if (!active) return null;

  return (
    <div className={cn("g-notice-slot", className)}>
      <NoticeGlass width={width}>
        <div
          role="status"
          data-testid="degraded-status-banner"
          className="g-notice-body"
        >
          <TriangleAlert aria-hidden className="size-5 shrink-0" />
          <span className="g-notice-tx">{TEXT}</span>
          <Link href="/status" className="g-mini">
            Status
          </Link>
          <button
            type="button"
            className="g-ibtn"
            aria-label="Dismiss"
            onClick={() => setDismissed(true)}
            style={{ marginLeft: -8 }}
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
      </NoticeGlass>
    </div>
  );
}
