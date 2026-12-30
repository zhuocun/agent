"use client";

import {
  useContext,
  useEffect,
  useState,
  type ComponentProps,
  type JSX,
} from "react";

import type { ActivityBody } from "@/components/chat/activity-dialog";
import { hasOtherModel } from "@/components/chat/model-copy-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { fetchActivity, fetchDataProcessing } from "@/lib/apiClient";
import { ModelChoiceContext } from "@/lib/model-choice";
import type { ActivityEvent, DataProcessingRollup } from "@/lib/types";

import "./dialogs-e2-glass.css";

const PAGE_SIZE = 25;

const EVENT_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.upgrade": "Created your account",
  "auth.signout": "Signed out",
  "byok.upsert": "Saved a provider API key",
  "byok.revoke": "Removed a provider API key",
  "account.export": "Exported your data",
  "account.delete": "Deleted an account",
  "share.mint": "Created a public share link",
  "share.revoke": "Removed a public share link",
  "retention.purge": "Old chats removed by your retention setting",
  "moderation.blocked": "A message was blocked by a safety rule",
  "moderation.appeal": "Requested a review of a blocked message",
};

function eventLabel(eventType: string): string {
  return (
    EVENT_LABELS[eventType] ??
    eventType
      .split(/[._]/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ")
  );
}

// The same day-month order as the glass chat list.
const TIME_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return TIME_FMT.format(parsed);
}

function jurisdictionPhrase(jurisdiction: string | null): string {
  return jurisdiction ?? "an undisclosed region (policy unavailable)";
}

export function ActivityBodyGlass({
  active,
  onSwitchRoute,
}: ComponentProps<typeof ActivityBody>): JSX.Element {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [rollup, setRollup] = useState<DataProcessingRollup | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let cancelled = false;
    void (async () => {
      try {
        const [firstPage, processing] = await Promise.all([
          fetchActivity(undefined, PAGE_SIZE, controller.signal),
          fetchDataProcessing(controller.signal),
        ]);
        if (cancelled) return;
        setEvents(firstPage);
        setRollup(processing);
        setHasMore(firstPage.length === PAGE_SIZE);
        setLoaded(true);
      } catch {
        if (cancelled) return;
        setError("Couldn't load your activity. Please try again.");
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [active]);

  const choice = useContext(ModelChoiceContext);
  const canChangeModel = choice !== null && hasOtherModel(choice);
  const loading = active && !loaded && error === null;
  const buckets = rollup?.byProvider ?? [];
  const substitutions = buckets.reduce(
    (sum, bucket) => sum + bucket.substitutionCount,
    0,
  );

  const handleLoadMore = async (): Promise<void> => {
    const oldest = events[events.length - 1];
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const next = await fetchActivity(
        `${oldest.createdAt}|${oldest.id}`,
        PAGE_SIZE,
      );
      setEvents((prev) => [...prev, ...next]);
      setHasMore(next.length === PAGE_SIZE);
    } catch {
      setLoadMoreError("Couldn't load more activity. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div data-testid="activity-dialog" className="e2-body">
      <span hidden data-glass-mount="activity-dialog-glass" />
      {loading ? (
        <section className="g-card e2-group" aria-busy="true">
          <div className="g-row">
            <SkeletonGlass width="75%" label="Loading activity" />
          </div>
        </section>
      ) : null}
      {error ? (
        <p role="alert" className="e2-error">
          {error}
        </p>
      ) : null}
      {!loading && !error ? (
        <>
          <section className="e2-group">
            <h3>Where Your Messages Went</h3>
            {rollup && rollup.totalAttributed > 0 ? (
              <ul className="g-card" data-testid="data-processing-list">
                {buckets.map((bucket) => (
                  <li
                    key={bucket.providerId}
                    className="g-row"
                    data-testid="data-processing-bucket"
                  >
                    <span className="e2-row-main">
                      {jurisdictionPhrase(bucket.jurisdiction)}
                      <span className="e2-sub">
                        {bucket.providerLabel}
                        {bucket.isByokCount > 0 ? " · your key" : ""}
                        {` · ${bucket.platformCount} on platform key`}
                        {bucket.substitutionCount > 0
                          ? ` · ${bucket.substitutionCount} re-routed`
                          : ""}
                      </span>
                    </span>
                    <span className="e2-row-value">{bucket.messageCount}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="e2-lead">
                No processed messages yet. Once you chat, the providers that
                handled your turns appear here.
              </p>
            )}
            <p className="e2-foot">
              Last 30 days.
              {substitutions === 1
                ? " 1 message was answered by a different model than you chose."
                : substitutions > 1
                  ? ` ${substitutions} messages were answered by a different model than you chose.`
                  : ""}
            </p>
          </section>
          {onSwitchRoute && canChangeModel ? (
            <section className="g-card e2-group">
              <button
                type="button"
                className="g-row e2-act"
                data-testid="activity-switch-route"
                onClick={onSwitchRoute}
              >
                Change Model
              </button>
            </section>
          ) : null}
          <section className="e2-group">
            <h3>Account Events</h3>
            {events.length === 0 ? (
              <p className="e2-lead">No account activity recorded yet.</p>
            ) : (
              <ul className="g-card" data-testid="activity-list">
                {events.map((event) => (
                  <li
                    key={event.id}
                    className="g-row"
                    data-testid="activity-event"
                  >
                    <span className="e2-row-main">
                      {eventLabel(event.eventType)}
                      <time className="e2-sub" dateTime={event.createdAt}>
                        {formatTimestamp(event.createdAt)}
                      </time>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {loadMoreError ? (
              <p role="alert" className="e2-error">
                {loadMoreError}
              </p>
            ) : null}
            {hasMore ? (
              <ButtonGlass
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={loadingMore}
                data-testid="activity-load-more"
              >
                {loadingMore ? "Loading…" : "Load More"}
              </ButtonGlass>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
