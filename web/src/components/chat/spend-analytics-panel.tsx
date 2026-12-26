"use client";

import { useEffect, useState, type JSX } from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { fetchSpendAnalytics } from "@/lib/apiClient";
import type { SpendAnalytics } from "@/lib/types";
import { formatUsdCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";

const RANGE_OPTIONS: ReadonlyArray<{ days: number; label: string }> = [
  { days: 7, label: "7d" },
  { days: 30, label: "30d" },
  { days: 90, label: "90d" },
];

function formatDayLabel(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function csvField(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv(data: SpendAnalytics): string {
  const rows: string[] = ["section,label,costUsd,messageCount"];
  rows.push(
    `summary,${csvField("Cumulative meter")},${data.cumulativeMeterUsd},`,
  );
  rows.push(
    `summary,${csvField("Surviving messages")},${data.survivingMessagesUsd},`,
  );
  for (const day of data.daily) {
    rows.push(`daily,${csvField(day.date)},${day.costUsd},${day.messageCount}`);
  }
  for (const model of data.byModel) {
    rows.push(
      `model,${csvField(model.label)},${model.costUsd},${model.messageCount}`,
    );
  }
  for (const convo of data.byConversation) {
    rows.push(
      `conversation,${csvField(convo.title)},${convo.costUsd},${convo.messageCount}`,
    );
  }
  return rows.join("\n");
}

function downloadBlob(filename: string, contents: string, mime: string): void {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Longitudinal spend analytics — the canonical price/spend display surface. */
export function SpendAnalyticsPanel({
  active = true,
}: {
  active?: boolean;
}): JSX.Element {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<SpendAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const result = await fetchSpendAnalytics(days, controller.signal);
        if (controller.signal.aborted) return;
        setData(result);
        setError(null);
      } catch {
        if (controller.signal.aborted) return;
        setError("Spend data could not be loaded.");
      }
    })();
    return () => controller.abort();
  }, [active, days]);

  // Figures belong to the selected window only. A slower response, or a
  // failed one, must not keep the previous range on screen.
  const displayed = data !== null && data.rangeDays === days ? data : null;
  const loading = displayed === null && error === null;
  const maxDaily = displayed
    ? displayed.daily.reduce((acc, day) => Math.max(acc, day.costUsd), 0)
    : 0;

  return (
    <section
      className="space-y-4"
      data-testid="spend-analytics-panel"
      aria-labelledby="spend-analytics-heading"
    >
      <div className="space-y-1">
        <h3
          id="spend-analytics-heading"
          className="ui-list-row font-medium text-foreground"
        >
          Usage &amp; spend
        </h3>
        <p className="ui-caption leading-snug text-muted-foreground">
          Longitudinal model spend over the selected window.
        </p>
      </div>

      <ToggleGroup
        value={[String(days)]}
        onValueChange={(values) => {
          const nextDays = Number(values[0]);
          if (!RANGE_OPTIONS.some((option) => option.days === nextDays)) return;
          if (nextDays !== days) setError(null);
          setDays(nextDays);
        }}
        aria-label="Spend range"
        className="grid w-full grid-cols-3 gap-0 overflow-hidden rounded-full border border-border/70 bg-secondary/40 p-0.5 [@media(hover:none)]:gap-2"
      >
        {RANGE_OPTIONS.map((option) => {
          const selected = option.days === days;
          return (
            <ToggleGroupItem
              key={option.days}
              value={String(option.days)}
              type="button"
              data-testid={`spend-range-${option.days}`}
              className={cn(
                "min-w-0 h-auto min-h-0 rounded-full px-3 py-1.5 text-base md:text-sm ui-list-row font-medium transition-colors [@media(hover:none)]:min-h-11",
                selected
                  ? "bg-background text-foreground shadow-glass-ambient aria-pressed:bg-background"
                  : "bg-transparent text-muted-foreground hover:bg-transparent hover:text-foreground",
              )}
            >
              {option.label}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>

      {error ? (
        <p className="ui-body text-destructive-text" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <div className="glass-clear rounded-2xl px-3.5 py-3">
          <p className="ui-caption text-muted-foreground">
            <span>Cumulative meter</span>
            <span className="ml-1 ui-caption text-muted-foreground">(monthly rollups the window touches, in full)</span>
          </p>
          <p
            className="mt-0.5 font-mono text-base tabular-nums"
            data-testid="spend-total-cumulative"
          >
            {displayed ? formatUsdCurrency(displayed.cumulativeMeterUsd) : "—"}
          </p>
        </div>
        <div className="glass-clear rounded-2xl px-3.5 py-3">
          <p className="ui-caption text-muted-foreground">Surviving messages</p>
          <p
            className="mt-0.5 font-mono text-base tabular-nums"
            data-testid="spend-total-surviving"
          >
            {displayed
              ? formatUsdCurrency(displayed.survivingMessagesUsd)
              : "—"}
          </p>
        </div>
      </div>
      <p className="ui-caption leading-snug text-muted-foreground">
        The <span className="font-medium">cumulative meter</span> sums the
        monthly rollups the selected window touches, including each of those
        months in full. Regenerated or deleted turns stay in the cumulative
        meter, and surviving messages are only the replies still in your threads.
      </p>

      <section className="space-y-2">
        <h4 className="ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase">
          Daily spend
        </h4>
        {/* Table first, chart second: the bars are aria-hidden and carry their
            values only in a title tooltip, so the series needs a real text
            equivalent — the shape the By model list below already has. */}
        {displayed && displayed.daily.length > 0 ? (
          <table className="sr-only" data-testid="spend-daily-table">
            <caption>Daily spend</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Cost</th>
                <th scope="col">Messages</th>
              </tr>
            </thead>
            <tbody>
              {displayed.daily.map((day) => (
                <tr key={day.date}>
                  <th scope="row">{formatDayLabel(day.date)}</th>
                  <td>{formatUsdCurrency(day.costUsd)}</td>
                  <td>{day.messageCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {displayed && displayed.daily.length > 0 ? (
          <div
            className="flex h-28 items-end gap-0.5"
            data-testid="spend-daily-bars"
            aria-hidden
          >
            {displayed.daily.map((day) => {
              const heightPct =
                maxDaily > 0 ? (day.costUsd / maxDaily) * 100 : 0;
              return (
                <div
                  key={day.date}
                  className="group flex h-full min-w-0 flex-1 items-end"
                  title={`${formatDayLabel(day.date)}: ${formatUsdCurrency(day.costUsd)} (${day.messageCount} msg)`}
                >
                  <div
                    className="w-full rounded-t-sm border border-transparent bg-brand/70 transition-colors group-hover:bg-brand forced-colors:border-[CanvasText] forced-colors:bg-[Highlight]"
                    style={{
                      height: `${Math.max(heightPct, day.costUsd > 0 ? 4 : 0)}%`,
                    }}
                  />
                </div>
              );
            })}
          </div>
        ) : loading ? (
          <p className="ui-caption text-muted-foreground">Loading…</p>
        ) : displayed ? (
          <p className="ui-caption text-muted-foreground">
            No spend in this window.
          </p>
        ) : null}
        {displayed && displayed.daily.length > 0 ? (
          <div className="flex justify-between ui-caption text-muted-foreground">
            <span>{formatDayLabel(displayed.daily[0]!.date)}</span>
            <span>
              {formatDayLabel(displayed.daily[displayed.daily.length - 1]!.date)}
            </span>
          </div>
        ) : null}
      </section>

      {displayed && displayed.byModel.length > 0 ? (
        <section className="space-y-1.5">
          <h4 className="ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase">
            By model
          </h4>
          <ul className="space-y-1" data-testid="spend-by-model">
            {displayed.byModel.map((model) => (
              <li
                key={model.label}
                className="flex items-center justify-between gap-3 ui-list-row"
              >
                <span className="min-w-0 truncate">
                  {model.label}
                  <span className="ml-1.5 ui-caption text-muted-foreground">
                    {model.messageCount} msg
                  </span>
                </span>
                <span className="shrink-0 font-mono tabular-nums">
                  {formatUsdCurrency(model.costUsd)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {displayed && displayed.byConversation.length > 0 ? (
        <section className="space-y-1.5">
          <h4 className="ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase">
            Top conversations
          </h4>
          <ul className="space-y-1" data-testid="spend-by-conversation">
            {displayed.byConversation.map((convo) => (
              <li
                key={convo.conversationId}
                className="flex items-center justify-between gap-3 ui-list-row"
              >
                <span className="min-w-0 truncate">
                  {convo.title || "Untitled"}
                  <span className="ml-1.5 ui-caption text-muted-foreground">
                    {convo.messageCount} msg
                  </span>
                </span>
                <span className="shrink-0 font-mono tabular-nums">
                  {formatUsdCurrency(convo.costUsd)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t border-border/50 pt-3">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!displayed}
          data-testid="spend-export-csv"
          onClick={() => {
            if (!displayed) return;
            downloadBlob(
              `spend-${displayed.rangeDays}d.csv`,
              toCsv(displayed),
              "text/csv;charset=utf-8",
            );
          }}
        >
          <Download aria-hidden className="size-3.5" />
          <span>Export CSV</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!displayed}
          data-testid="spend-export-json"
          onClick={() => {
            if (!displayed) return;
            downloadBlob(
              `spend-${displayed.rangeDays}d.json`,
              JSON.stringify(displayed, null, 2),
              "application/json",
            );
          }}
        >
          <Download aria-hidden className="size-3.5" />
          <span>Export JSON</span>
        </Button>
      </div>
    </section>
  );
}
