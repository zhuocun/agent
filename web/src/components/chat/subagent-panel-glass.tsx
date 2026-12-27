"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";

import {
  ensureAreaDCss,
  openResearchDetails,
  setResearchDetails,
  type ResearchDetails,
  type ResearchWorker,
} from "@/components/chat/sources-panel-glass";
import { ToolGroupPanelGlass } from "@/components/chat/tool-group-panel-glass";
import { ToolPartViewGlass } from "@/components/chat/tool-part-glass";
import { WebSearchPanelGlass } from "@/components/chat/web-search-panel-glass";
import { formatUsdMeter } from "@/lib/money";
import { panelAnswerForSection } from "@/lib/agentic-layout";
import { stripToolMarkup } from "@/lib/strip-tool-markup";
import { useGlassShell } from "@/lib/glass-shell-context";
import { useLayout } from "@/lib/use-layout";
import type { ToolGroup, WebSearchGroup } from "@/lib/tool-groups";
import type { RunCostState } from "@/lib/stream-client";
import type { ModelAttribution, SubagentOutcome } from "@/lib/types";
import type { MessagePart } from "@/lib/types";

export interface SubagentSection {
  subagentId: string;
  label: string;
  role: string;
  status: "running" | "done";
  outcome?: SubagentOutcome;
  costUsd?: number;
  attribution?: Pick<
    ModelAttribution,
    | "servedModelLabel"
    | "providerLabel"
    | "requestedTierId"
    | "servedTierId"
    | "substitution"
  > &
    Partial<ModelAttribution>;
  reasoning: string;
  answer: string;
}

interface SubagentPanelProps {
  sections: SubagentSection[];
  runCost?: RunCostState | null;
  panelWebSearchGroups?: WebSearchGroup[];
  webSearchBySubagentId?: ReadonlyMap<string, WebSearchGroup[]>;
  panelToolGroups?: ToolGroup[];
  toolGroupsBySubagentId?: ReadonlyMap<string, ToolGroup[]>;
  panelLiveToolParts?: LiveToolPart[];
  liveToolPartsBySubagentId?: ReadonlyMap<string, LiveToolPart[]>;
  onToolDecision?: (d: {
    toolCallId: string;
    decision: "approve" | "deny";
    editedInput?: Record<string, unknown>;
  }) => void;
}

type LiveToolPart = Extract<MessagePart, { type: "tool_call" | "tool_result" }>;

function roleLabel(role: string): string {
  switch (role) {
    case "primary":
      return "Primary";
    case "worker":
      return "Worker";
    case "aggregator":
      return "Aggregator";
    case "orchestrator":
      return "Orchestrator";
    case "verifier":
      return "Verifier";
    default:
      return role;
  }
}

function workerState(section: SubagentSection): ResearchWorker["state"] {
  if (section.status === "running") return "run";
  const outcome = section.outcome ?? "succeeded";
  switch (outcome) {
    case "failed":
      return "fail";
    case "cancelled":
    case "budget_cancelled":
    case "stopped":
      return "stop";
    case "succeeded":
      return "done";
    default: {
      const exhaustive: never = outcome;
      return exhaustive;
    }
  }
}

function toResearch(
  sections: SubagentSection[],
  runCost: RunCostState | null,
): ResearchDetails {
  const workers: ResearchWorker[] = sections.map((section) => ({
    label: section.label,
    role: roleLabel(section.role),
    state: workerState(section),
    detail:
      section.outcome === "failed"
        ? section.answer || section.reasoning || undefined
        : undefined,
  }));
  const running = sections.some((section) => section.status === "running");
  return {
    cost: runCost?.subtotalUsd ?? 0,
    cap: runCost?.capUsd ?? 0,
    workers,
    done: !running,
  };
}

export function SubagentPanelGlass({
  sections: rawSections,
  runCost = null,
  panelWebSearchGroups = [],
  webSearchBySubagentId,
  panelToolGroups = [],
  toolGroupsBySubagentId,
  panelLiveToolParts = [],
  liveToolPartsBySubagentId,
  onToolDecision,
}: SubagentPanelProps) {
  const sections = rawSections.map((section) => ({
    ...section,
    label: stripToolMarkup(section.label),
    reasoning: stripToolMarkup(section.reasoning),
    answer: stripToolMarkup(section.answer),
  }));
  const research = useMemo(
    () => toResearch(sections, runCost),
    [sections, runCost],
  );
  const shell = useGlassShell();
  const layout = useLayout({
    detailsOpen: shell?.detailsOpen ?? false,
    compareOpen: shell?.compareOpen ?? false,
    listFloated: shell?.listFloated ?? false,
  });
  const runningCount = sections.filter((section) => section.status === "running").length;
  const isDeepResearch = sections.some(
    (section) => section.role === "worker" || section.role === "aggregator",
  );
  const title = isDeepResearch ? "Deep Research" : "Agent activity";
  const done = runningCount === 0;
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? !done;

  useEffect(() => {
    ensureAreaDCss();
  }, []);

  useEffect(() => {
    setResearchDetails(research);
  }, [research]);

  if (sections.length === 0) return null;

  const workerCount = sections.filter((section) => section.role === "worker").length;
  const summary = done
    ? `${workerCount || sections.length} workers`
    : `${runningCount} running`;
  const cap = research.cap > 0 ? research.cap : 1;
  const width = Math.max(0, Math.min(100, (research.cost / cap) * 100));
  const isEstimate =
    runCost?.confidence === "estimate" || runCost?.phase === "plan";

  const onToggle = () => {
    if (done && layout.mode === "wide" && window.innerWidth >= 1024) {
      openResearchDetails(research);
      return;
    }
    setUserOpen(!open);
  };

  return (
    <div className="g-d-block" data-testid="subagent-panel">
      <button
        type="button"
        className="g-d-stp t-sh"
        data-testid="subagent-panel-trigger"
        aria-expanded={open}
        aria-label={`${title} — toggle details`}
        style={{ margin: "-6px 0", color: "var(--label)" }}
        onClick={onToggle}
      >
        <span style={{ fontWeight: 600 }}>{title}</span>
        <span style={{ flex: 1, color: "var(--label2)" }}>{summary}</span>
        <ChevronRight aria-hidden className="chev" size={16} />
      </button>
      {runCost ? (
        <>
          <div
            className="g-d-meter"
            data-testid="run-cost-meter"
            data-confidence={runCost.confidence ?? "exact"}
            data-phase={runCost.phase ?? "final"}
            role="meter"
            aria-label={`Run cost${isEstimate ? " estimated" : ""} ${formatUsdMeter(runCost.subtotalUsd)}${
              runCost.capUsd > 0 ? ` of ${formatUsdMeter(runCost.capUsd)} cap` : ""
            }`}
            aria-valuemin={0}
            aria-valuemax={runCost.capUsd > 0 ? runCost.capUsd : undefined}
            aria-valuenow={Number(runCost.subtotalUsd.toFixed(4))}
            style={{ margin: "8px 0 6px" }}
          >
            <i style={{ width: `${width}%` }} />
          </div>
          <div className="t-fn" style={{ color: "var(--label2)" }}>
            {isEstimate ? "Est. " : ""}
            {formatUsdMeter(runCost.subtotalUsd)}
            {runCost.capUsd > 0 ? ` of ${formatUsdMeter(runCost.capUsd)} cap` : ""}
          </div>
        </>
      ) : null}
      {open ? (
        <div className="g-d-run t-sh" style={{ marginTop: 6 }}>
          {panelWebSearchGroups.map((group, idx) => (
            <WebSearchPanelGlass
              key={`panel-web-search-${idx}`}
              group={group}
              onDecision={onToolDecision}
              embedded
            />
          ))}
          {panelToolGroups.map((group, idx) => (
            <ToolGroupPanelGlass
              key={`panel-tools-${idx}`}
              group={group}
              onDecision={onToolDecision}
              embedded
            />
          ))}
          {panelLiveToolParts.map((part, idx) => (
            <ToolPartViewGlass
              key={
                part.type === "tool_call"
                  ? `call-${part.id}`
                  : `result-${part.toolCallId}-${idx}`
              }
              part={part}
              onDecision={onToolDecision}
              embedded
            />
          ))}
          {sections.map((section) => {
            const state = workerState(section);
            const panelAnswer = panelAnswerForSection(section);
            return (
              <div
                className="w"
                key={section.subagentId}
                data-testid="subagent-row"
                data-subagent-id={section.subagentId}
              >
                <span
                  className={`g ${
                    state === "done" ? "grn" : state === "fail" ? "red" : "sec"
                  }`}
                >
                  {state === "run" ? (
                    <span data-testid="subagent-outcome-running">●</span>
                  ) : state === "fail" ? (
                    <span data-testid="subagent-outcome-failed">×</span>
                  ) : state === "stop" ? (
                    <span data-testid="subagent-outcome-cancelled">−</span>
                  ) : (
                    <span data-testid="subagent-outcome-succeeded">✓</span>
                  )}
                </span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span
                    style={{ display: "block" }}
                    data-testid="subagent-label"
                  >
                    {section.label}
                  </span>
                  <span
                    className="t-fn"
                    data-testid="subagent-role-badge"
                    style={{ color: "var(--label2)" }}
                  >
                    {roleLabel(section.role)} ·{" "}
                    {state === "done"
                      ? "Done"
                      : state === "fail"
                        ? "Failed"
                        : state === "stop"
                          ? "Stopped"
                          : "Running"}
                  </span>
                  {section.status === "done" &&
                  section.attribution?.servedModelLabel ? (
                    <span
                      className="t-fn"
                      data-testid="subagent-served-model"
                      style={{ display: "block", color: "var(--label2)" }}
                    >
                      {section.attribution.servedModelLabel}
                    </span>
                  ) : null}
                  {section.attribution?.substitution ? (
                    <span
                      className="t-fn"
                      data-testid="subagent-substitution-callout"
                    >
                      Rerouted → {section.attribution.servedModelLabel}
                    </span>
                  ) : null}
                  {section.reasoning ? (
                    <p className="t-fn" style={{ color: "var(--label2)" }}>
                      {section.reasoning}
                    </p>
                  ) : null}
                  {panelAnswer ? (
                    <p className="t-fn" style={{ color: "var(--label2)" }}>
                      {panelAnswer}
                    </p>
                  ) : null}
                  {(webSearchBySubagentId?.get(section.subagentId) ?? []).map(
                    (group, idx) => (
                      <WebSearchPanelGlass
                        key={`${section.subagentId}-web-search-${idx}`}
                        group={group}
                        onDecision={onToolDecision}
                        embedded
                      />
                    ),
                  )}
                  {(toolGroupsBySubagentId?.get(section.subagentId) ?? []).map(
                    (group, idx) => (
                      <ToolGroupPanelGlass
                        key={`${section.subagentId}-tools-${idx}`}
                        group={group}
                        onDecision={onToolDecision}
                        embedded
                      />
                    ),
                  )}
                  {(liveToolPartsBySubagentId?.get(section.subagentId) ?? []).map(
                    (part, idx) => (
                      <ToolPartViewGlass
                        key={
                          part.type === "tool_call"
                            ? `call-${part.id}`
                            : `result-${part.toolCallId}-${idx}`
                        }
                        part={part}
                        onDecision={onToolDecision}
                        embedded
                      />
                    ),
                  )}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export { SubagentPanelGlass as SubagentPanel };
