"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";

import { ensureAreaDCss } from "@/components/chat/sources-panel-glass";
import type { ToolRun, WebSearchGroup } from "@/lib/tool-groups";

interface WebSearchPanelProps {
  group: WebSearchGroup;
  onDecision?: (d: {
    toolCallId: string;
    decision: "approve" | "deny";
    editedInput?: Record<string, unknown>;
  }) => void;
  embedded?: boolean;
}

function formatSearchStatusLabel(
  label: string,
  state: "active" | "done",
): string {
  if (state !== "done") return label;
  if (label === "Searching the web…") return "Searched the web";
  return label;
}

function sourceCount(group: WebSearchGroup): number {
  let total = 0;
  for (const run of group.runs) {
    const output = run.result?.output;
    if (output && typeof output === "object" && !Array.isArray(output)) {
      const results = (output as Record<string, unknown>).results;
      if (Array.isArray(results)) total += results.length;
    }
  }
  return total;
}

function buildSummary(group: WebSearchGroup): string {
  const queryCount = group.runs.length;
  const queryNoun = queryCount === 1 ? "query" : "queries";
  const sources = sourceCount(group);
  const parts: string[] = [`${queryCount} ${queryNoun}`];
  if (sources > 0) {
    parts.push(`${sources} source${sources === 1 ? "" : "s"}`);
  }
  if (group.failedCount > 0) {
    parts.push(`${group.failedCount} failed`);
  }
  return parts.join(" · ");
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

function runLine(run: ToolRun): { query: string; failed: boolean; extra: string } {
  const query =
    extractRunQuery(run) ??
    run.call?.label ??
    run.result?.label ??
    "Web search";
  const status = run.status;
  switch (status) {
    case "pending":
    case "running":
      return { query, failed: false, extra: " · searching…" };
    case "awaiting_approval":
      return { query, failed: false, extra: " · awaiting approval" };
    case "succeeded": {
      const count = extractRunSourceCount(run);
      return {
        query,
        failed: false,
        extra:
          count !== null
            ? ` · ${count} ${count === 1 ? "source" : "sources"}`
            : "",
      };
    }
    case "failed":
      return {
        query,
        failed: true,
        extra: run.result?.error ? ` · ${run.result.error}` : "",
      };
    case "cancelled":
      return { query, failed: false, extra: " · cancelled" };
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

export function WebSearchPanelGlass({
  group,
  embedded = false,
}: WebSearchPanelProps) {
  const isLive =
    group.status === "running" ||
    group.status === "pending" ||
    group.statusPart?.state === "active";
  const statusLabel =
    isLive && group.statusPart
      ? formatSearchStatusLabel(group.statusPart.label, group.statusPart.state)
      : null;
  const summary = buildSummary(group);
  const triggerDetail = statusLabel ?? summary;
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? isLive;

  useEffect(() => {
    ensureAreaDCss();
  }, []);

  return (
    <div
      data-testid="web-search-panel"
      className={embedded ? undefined : "g-d-block"}
    >
      <button
        type="button"
        className="g-d-stp t-sh"
        data-testid="web-search-trigger"
        aria-expanded={open}
        aria-label={`Web search, ${summary} — toggle details`}
        onClick={() => setUserOpen(!open)}
      >
        <span>
          Web search
          {triggerDetail ? ` · ${triggerDetail}` : ""}
        </span>
        <ChevronRight aria-hidden className="chev" size={16} />
      </button>
      {open ? (
        <div className="g-d-steps t-sh">
          <div className="st">
            <b>Web searches</b>
            {group.runs.map((run, idx) => {
              const line = runLine(run);
              return (
                <span key={`${run.id}-${idx}`} data-testid="web-search-run">
                  {line.failed ? <span className="org">Failed: </span> : null}
                  {line.query}
                  {line.extra}
                </span>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
