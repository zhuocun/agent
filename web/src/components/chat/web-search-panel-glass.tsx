"use client";

import type { ComponentProps, ComponentType, ReactNode } from "react";

import type { WebSearchPanel } from "@/components/chat/web-search-panel";
import type { ToolRun, WebSearchGroup } from "@/lib/tool-groups";

import "@/styles/glass-area-d.css";

function formatSearchStatusLabel(
  label: string,
  state: "active" | "done",
): string {
  if (state !== "done") return label;
  if (label === "Searching the web…") return "Searched the web";
  return label;
}

function extractRunQuery(run: ToolRun): string | null {
  const callInput = run.call?.input;
  if (callInput && typeof callInput === "object" && !Array.isArray(callInput)) {
    const query = (callInput as Record<string, unknown>).query;
    if (typeof query === "string" && query.trim()) return query.trim();
  }
  const resultOutput = run.result?.output;
  if (
    resultOutput &&
    typeof resultOutput === "object" &&
    !Array.isArray(resultOutput)
  ) {
    const query = (resultOutput as Record<string, unknown>).query;
    if (typeof query === "string" && query.trim()) return query.trim();
  }
  return null;
}

function extractRunSourceCount(run: ToolRun): number | null {
  const output = run.result?.output;
  if (output && typeof output === "object" && !Array.isArray(output)) {
    const results = (output as Record<string, unknown>).results;
    if (Array.isArray(results)) return results.length;
  }
  const summary = run.result?.summary;
  if (summary) {
    const match = /^(\d+)\s+sources?$/.exec(summary);
    if (match) return Number(match[1]);
  }
  return null;
}

function WebSearchRunRow({ run }: { run: ToolRun }) {
  const query =
    extractRunQuery(run) ??
    run.call?.label ??
    run.result?.label ??
    "Web search";
  const sourceCount = extractRunSourceCount(run);
  const status = run.status;

  let line: ReactNode;
  switch (status) {
    case "pending":
    case "running":
      line = (
        <span>
          {query} · searching…
        </span>
      );
      break;
    case "awaiting_approval":
      line = <span>{query} · awaiting approval</span>;
      break;
    case "succeeded":
      line = (
        <span>
          {query}
          {sourceCount !== null
            ? ` · ${sourceCount} source${sourceCount === 1 ? "" : "s"}`
            : ""}
        </span>
      );
      break;
    case "failed":
      line = (
        <span>
          <span className="g-d-fail">Failed: </span>
          {query}
          {run.result?.error ? ` · ${run.result.error}` : ""}
        </span>
      );
      break;
    case "cancelled":
      line = <span>{query} · cancelled</span>;
      break;
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }

  return (
    <li data-testid="web-search-run" className="g-d-line">
      {line}
    </li>
  );
}

export function WebSearchPanelGlass({
  current: Current,
  group,
}: ComponentProps<typeof WebSearchPanel> & {
  current?: ComponentType<ComponentProps<typeof WebSearchPanel>>;
}) {
  void Current;
  const isLive =
    group.status === "running" ||
    group.status === "pending" ||
    group.statusPart?.state === "active";
  const statusLabel =
    isLive && group.statusPart
      ? formatSearchStatusLabel(group.statusPart.label, group.statusPart.state)
      : null;

  return (
    <div data-testid="web-search-panel" className="g-d-line">
      <span hidden data-glass-mount="web-search-panel-glass" />
      <b>Web searches</b>
      {statusLabel ? <span>{statusLabel}</span> : null}
      <ul style={{ margin: 0, padding: 0 }}>
        {group.runs.map((run, idx) => (
          <WebSearchRunRow key={`${run.id}-${idx}`} run={run} />
        ))}
      </ul>
    </div>
  );
}

export type { WebSearchGroup };
