"use client";

import { useEffect, useState, type JSX } from "react";

import { Button } from "@/components/ui/button";
import {
  peekAnyLoadFailure,
  reloadForMissingChunks,
  retryFailedLoads,
  subscribeLazyModules,
} from "@/lib/lazy-overlay";
import { cn } from "@/lib/utils";

export function ChunkRecoveryBanner({
  className,
}: {
  className?: string;
}): JSX.Element | null {
  const [failure, setFailure] = useState(() => peekAnyLoadFailure());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return subscribeLazyModules(() => {
      setFailure(peekAnyLoadFailure());
    });
  }, []);

  if (!failure) return null;

  const gone = failure === "gone";
  return (
    <div className={cn("relative z-[80] flex justify-center px-3 pt-1", className)}>
      <div
        role="alert"
        data-testid="chunk-recovery-banner"
        className="inline-flex min-h-11 max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full bg-muted px-3.5 py-1 ui-caption text-muted-foreground ring-1 ring-border"
      >
        <span className="min-w-0 text-foreground">
          {gone
            ? "This part of the app is missing. Reload to get the latest version."
            : "This part of the app did not load. Check your connection, then try again."}
        </span>
        {gone ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-11 px-3"
            onClick={() => {
              reloadForMissingChunks();
            }}
          >
            Reload
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-11 px-3"
            disabled={busy}
            aria-busy={busy}
            onClick={() => {
              setBusy(true);
              void retryFailedLoads().finally(() => {
                setBusy(false);
                setFailure(peekAnyLoadFailure());
              });
            }}
          >
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}
