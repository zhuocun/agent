"use client";

import { useEffect, useMemo, useState, type JSX, type ReactNode } from "react";

import { ButtonGlass } from "@/components/ui/button-glass";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import { SegmentGlass } from "@/components/ui/segment-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { fetchSpendAnalytics } from "@/lib/apiClient";
import { formatUsdCurrency } from "@/lib/money";
import type { SpendAnalytics } from "@/lib/types";

import "@/components/chat/settings-glass.css";

const RANGE_OPTIONS: ReadonlyArray<{ days: number; label: string }> = [
  { days: 7, label: "7 Days" },
  { days: 30, label: "30 Days" },
  { days: 90, label: "90 Days" },
];

const LOADING_BARS = [38, 55, 30, 70, 46, 82, 60, 35, 64, 50, 74, 42, 58, 88, 66];

function formatDayLabel(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

// A 90-day bar adds up several days, so it is named for all of them.
function formatBinLabel(start: string, end: string): string {
  const first = formatDayLabel(start);
  if (start === end) return first;
  const last = formatDayLabel(end);
  const [month] = first.split(" ");
  return `${first}–${last.startsWith(`${month} `) ? last.slice(month!.length + 1) : last}`;
}

// The server's running total counts whole months, in UTC, from the one the
// period opens in.
function meterStart(days: number): Date {
  const opens = new Date(Date.now() - days * 86_400_000);
  return new Date(Date.UTC(opens.getUTCFullYear(), opens.getUTCMonth(), 1));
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

export function SpendAnalyticsPanelGlass({
  active = true,
  afterBreakdown,
  onOpenChat,
}: {
  active?: boolean;
  afterBreakdown?: ReactNode;
  onOpenChat: (conversationId: string, row: HTMLElement) => void;
}): JSX.Element {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<SpendAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [countMode, setCountMode] = useState<"all" | "kept">("all");
  const [reloadToken, setReloadToken] = useState(0);
  const [since, setSince] = useState(() => meterStart(30));

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const result = await fetchSpendAnalytics(days, controller.signal);
        if (controller.signal.aborted) return;
        setData(result);
        setSince(meterStart(days));
        setError(null);
      } catch {
        if (controller.signal.aborted) return;
        setError("Couldn't Load Usage");
      }
    })();
    return () => controller.abort();
  }, [active, days, reloadToken]);

  const displayed = data !== null && data.rangeDays === days ? data : null;
  const loading = displayed === null && error === null;
  const bins = useMemo(() => {
    if (!displayed) return [];
    const grouped: Array<SpendAnalytics["daily"][number] & { endDate: string }> =
      [];
    if (days <= 30) {
      return displayed.daily.map((day) => ({ ...day, endDate: day.date }));
    }
    displayed.daily.forEach((day, index) => {
      const bucket = Math.floor(index / 3);
      const current = grouped[bucket];
      if (!current) {
        grouped[bucket] = { ...day, endDate: day.date };
        return;
      }
      current.endDate = day.date;
      current.costUsd += day.costUsd;
      current.messageCount += day.messageCount;
    });
    return grouped;
  }, [days, displayed]);
  const maxDaily = bins.reduce((acc, day) => Math.max(acc, day.costUsd), 0);
  const selectedBin = selected === null ? null : bins[selected] ?? null;
  const modelTotal = displayed
    ? displayed.byModel.reduce((acc, model) => acc + model.costUsd, 0)
    : 0;
  const periodTotal = displayed
    ? countMode === "all"
      ? displayed.cumulativeMeterUsd
      : displayed.survivingMessagesUsd
    : 0;

  return (
    <section
      className="g-spend"
      data-testid={active ? "spend-analytics-panel" : undefined}
      data-glass-mount="spend-analytics-panel-glass"
      aria-labelledby="spend-analytics-heading"
    >
      <h3 id="spend-analytics-heading" className="sr-only">
        Usage and spend
      </h3>

      <section className="g-grp">
        <SegmentGlass
          label="Period"
          value={String(days)}
          options={RANGE_OPTIONS.map((option) => ({
            value: String(option.days),
            label: option.label,
            testId: `spend-range-${option.days}`,
          }))}
          onChange={(value) => {
            const nextDays = Number(value);
            if (!RANGE_OPTIONS.some((option) => option.days === nextDays)) {
              return;
            }
            if (nextDays !== days) {
              setError(null);
              setSelected(null);
            }
            setDays(nextDays);
          }}
        />
      </section>

      {error ? (
        <div className="g-empty" role="alert">
          <h3 className="t-t3">Couldn&apos;t Load Usage</h3>
          <p className="t-sh g-sec">Check your connection, then try again.</p>
          <ButtonGlass
            type="button"
            variant="primary"
            onClick={() => {
              setError(null);
              setData(null);
              setReloadToken((token) => token + 1);
            }}
          >
            Try Again
          </ButtonGlass>
        </div>
      ) : null}

      {loading ? (
        <>
          <p className="sr-only" role="status">
            Loading usage
          </p>
          <div aria-hidden="true">
          <section className="g-grp">
            <CardGlass>
              <div className="g-spend-skel">
                <SkeletonGlass width="92px" height={10} announce={false} />
                <SkeletonGlass
                  width="136px"
                  height={24}
                  announce={false}
                  style={{ marginTop: 12 }}
                />
                <div className="g-chart g-chart-skel">
                  {LOADING_BARS.map((height, index) => (
                    <span
                      key={index}
                      className="sk"
                      style={{ flex: 1, height: `${height}%` }}
                    />
                  ))}
                </div>
              </div>
            </CardGlass>
          </section>
          <section className="g-grp">
            <CardGlass>
              {[70, 54, 62].map((width) => (
                <div key={width} className="g-spend-skel-row">
                  <SkeletonGlass width={`${width}%`} announce={false} />
                  <SkeletonGlass
                    width="100%"
                    height={6}
                    announce={false}
                    style={{ marginTop: 13 }}
                  />
                </div>
              ))}
            </CardGlass>
          </section>
          </div>
        </>
      ) : null}

      {displayed ? (
        <>
          <section className="g-grp">
            <CardGlass>
              <div className="g-spend-hero">
                <div className="t-fn g-sec">
                  {selectedBin
                    ? formatBinLabel(selectedBin.date, selectedBin.endDate)
                    : countMode === "all"
                      ? `Since ${formatDayLabel(since.toISOString().slice(0, 10))}`
                      : `Last ${days} days`}
                </div>
                <div
                  className="t-t1 g-num"
                  data-testid={
                    selectedBin
                      ? undefined
                      : countMode === "all"
                        ? "spend-total-cumulative"
                        : "spend-total-surviving"
                  }
                >
                  {formatUsdCurrency(
                    selectedBin ? selectedBin.costUsd : periodTotal,
                  )}
                </div>
              </div>
              {table ? (
                displayed.daily.length > 0 ? (
                  <div className="g-tbl">
                    <table className="g-num" data-testid="spend-daily-table">
                      <caption className="sr-only">Daily spend</caption>
                      <thead>
                        <tr>
                          <th scope="col">Day</th>
                          <th scope="col">Spend</th>
                          <th scope="col">Messages</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...displayed.daily].reverse().map((day) => (
                          <tr key={day.date}>
                            <th scope="row">{formatDayLabel(day.date)}</th>
                            <td>{formatUsdCurrency(day.costUsd)}</td>
                            <td>{day.messageCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="g-ft">No spend in this window.</p>
                )
              ) : displayed.daily.length > 0 ? (
                <>
                  <div
                    className="g-chart"
                    role="group"
                    aria-label="Spend by day"
                    data-testid="spend-daily-bars"
                  >
                    {bins.map((day, index) => {
                      const heightPct =
                        maxDaily > 0 ? (day.costUsd / maxDaily) * 100 : 0;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          className={index === selected ? "on" : undefined}
                          aria-label={`${formatBinLabel(day.date, day.endDate)}, ${formatUsdCurrency(day.costUsd)}`}
                          aria-pressed={index === selected}
                          onClick={() =>
                            setSelected((current) =>
                              current === index ? null : index,
                            )
                          }
                        >
                          <i
                            style={{
                              height: `${Math.max(heightPct, day.costUsd > 0 ? 4 : 1.5)}%`,
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="g-chart-axis t-c1 g-sec">
                    <span>{formatDayLabel(displayed.daily[0]!.date)}</span>
                    <span>Today</span>
                  </div>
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
                </>
              ) : (
                <p className="g-ft">No spend in this window.</p>
              )}
              <CardRowGlass
                as="button"
                className="g-act g-sep"
                data-testid="spend-table-toggle"
                onClick={() => setTable((open) => !open)}
              >
                {table ? "Show as Chart" : "Show as Table"}
              </CardRowGlass>
            </CardGlass>
          </section>

          <section className="g-grp">
            <SegmentGlass
              label="What to count"
              value={countMode}
              options={[
                {
                  value: "all",
                  label: "Everything",
                  testId: "spend-count-all",
                },
                {
                  value: "kept",
                  label: "Kept Chats Only",
                  testId: "spend-count-kept",
                },
              ]}
              onChange={(value) => {
                if (value === "all" || value === "kept") setCountMode(value);
              }}
            />
            <p className="g-ft">
              {countMode === "all"
                ? `Every charge since ${since.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}, including chats you deleted.`
                : "Only chats that still exist. Deleted and temporary chats are left out."}
            </p>
          </section>

          {displayed.byModel.length > 0 ? (
            <section className="g-grp">
              <h3>By Model</h3>
              <CardGlass>
                <div data-testid="spend-by-model">
                  {displayed.byModel.map((model) => (
                    <div key={model.label} className="g-row g-spend-model">
                      <div className="g-spend-model-line">
                        <span className="g-m">{model.label}</span>
                        <span className="g-sec g-num">
                          {formatUsdCurrency(model.costUsd)}
                        </span>
                      </div>
                      <div className="g-meter">
                        <i
                          style={{
                            width: `${modelTotal > 0 ? (model.costUsd / modelTotal) * 100 : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </CardGlass>
            </section>
          ) : null}

          {displayed.byConversation.length > 0 ? (
            <section className="g-grp">
              <h3>Top Chats</h3>
              <CardGlass>
                <div data-testid="spend-by-conversation">
                  {displayed.byConversation.map((convo) => (
                    <CardRowGlass
                      key={convo.conversationId}
                      as="button"
                      onClick={(event) =>
                        onOpenChat(convo.conversationId, event.currentTarget)
                      }
                    >
                      <span className="g-m">
                        {convo.title || "Untitled"}
                        <span className="t-fn g-sec">
                          {" "}
                          {convo.messageCount} msg
                        </span>
                      </span>
                      <span className="g-v g-num">
                        {formatUsdCurrency(convo.costUsd)}
                      </span>
                    </CardRowGlass>
                  ))}
                </div>
              </CardGlass>
            </section>
          ) : null}

        </>
      ) : null}

      {afterBreakdown}

      {displayed ? (
          <section className="g-grp">
            <CardGlass>
              <CardRowGlass
                as="button"
                className="g-act"
                data-testid="spend-export-csv"
                onClick={() => {
                  downloadBlob(
                    `spend-${displayed.rangeDays}d.csv`,
                    toCsv(displayed),
                    "text/csv;charset=utf-8",
                  );
                }}
              >
                Export CSV
              </CardRowGlass>
              <CardRowGlass
                as="button"
                className="g-act"
                data-testid="spend-export-json"
                onClick={() => {
                  downloadBlob(
                    `spend-${displayed.rangeDays}d.json`,
                    JSON.stringify(displayed, null, 2),
                    "application/json",
                  );
                }}
              >
                Export JSON
              </CardRowGlass>
            </CardGlass>
          </section>
      ) : null}
    </section>
  );
}
