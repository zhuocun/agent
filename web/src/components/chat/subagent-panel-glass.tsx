"use client";

import { useState, type ComponentProps, type ComponentType } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  CircleMinus,
  Loader2,
  XCircle,
} from "lucide-react";

import {
  openPane,
  rememberPaneOpener,
  useAnswerId,
  useAnswerPart,
  useOwnsPane,
  type ResearchData,
  type ResearchLiveToolPart,
  type ResearchToolDecision,
} from "@/components/chat/sources-panel-glass";
import type { SubagentPanel, SubagentSection } from "@/components/chat/subagent-panel";
import { ToolGroupPanelGlass } from "@/components/chat/tool-group-panel-glass";
import { ToolPartViewGlass } from "@/components/chat/tool-part-glass";
import { WebSearchPanelGlass } from "@/components/chat/web-search-panel-glass";
import { useGlassShell } from "@/lib/glass-shell-context";
import { formatUsdMeter } from "@/lib/money";
import {
  panelAnswerForSection,
  type deriveAgenticRunSummary,
} from "@/lib/agentic-layout";
import { stripToolMarkup } from "@/lib/strip-tool-markup";
import type { RunCostState } from "@/lib/stream-client";
import type { ToolGroup, WebSearchGroup } from "@/lib/tool-groups";
import type { SubagentOutcome } from "@/lib/types";
import { useLayout } from "@/lib/use-layout";

import "@/styles/glass-area-d.css";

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

// A tool that waits for the person. Its card sits in the conversation, so the
// details never draw the same buttons again.
function isPendingApproval(part: ResearchLiveToolPart): boolean {
  return (
    part.type === "tool_call" &&
    part.status === "awaiting_approval" &&
    part.approvalState === "pending"
  );
}

function outcomeWord(
  status: "running" | "done",
  outcome?: SubagentOutcome,
): string {
  if (status === "running") return "Running";
  const resolved: SubagentOutcome = outcome ?? "succeeded";
  switch (resolved) {
    case "failed":
      return "Failed";
    case "cancelled":
    case "budget_cancelled":
    case "stopped":
      return "Stopped";
    case "succeeded":
      return "Done";
    default: {
      const _exhaustive: never = resolved;
      return _exhaustive;
    }
  }
}

export function ResearchPartialNote({
  summary,
  status,
  hasResearch,
}: {
  summary: ReturnType<typeof deriveAgenticRunSummary>;
  status?: string | null;
  hasResearch: boolean;
}) {
  let copy: string | null = null;
  if (summary?.budgetHalted) {
    copy = "Partial answer. Stopped early to stay within the run budget.";
  } else if (summary && summary.failedWorkers > 0) {
    copy = `Partial answer. ${summary.failedWorkers} worker${
      summary.failedWorkers === 1 ? "" : "s"
    } failed.`;
  } else if (status === "stopped" && hasResearch) {
    // Only the answer's own status says a person stopped it. A paused planner
    // also reports a stopped outcome.
    copy = "Partial answer. You stopped the run.";
  } else if (summary) {
    copy = "Partial answer. Some research steps did not finish.";
  }
  if (!copy) return null;
  return (
    <p role="status" data-testid="partial-synthesis-warning" className="g-d-note">
      <AlertTriangle aria-hidden className="size-5" />
      <span>{copy}</span>
    </p>
  );
}

export function ResearchWorkerList({
  sections,
  webSearchBySubagentId,
  toolGroupsBySubagentId,
  liveToolPartsBySubagentId,
  onToolDecision,
  showDetail = false,
}: {
  sections: SubagentSection[];
  webSearchBySubagentId?: ReadonlyMap<string, WebSearchGroup[]>;
  toolGroupsBySubagentId?: ReadonlyMap<string, ToolGroup[]>;
  liveToolPartsBySubagentId?: ReadonlyMap<string, ResearchLiveToolPart[]>;
  onToolDecision?: ResearchToolDecision;
  showDetail?: boolean;
}) {
  return (
    <div className="g-d-run">
      {sections.map((section) => {
        const searches = webSearchBySubagentId?.get(section.subagentId) ?? [];
        const tools = toolGroupsBySubagentId?.get(section.subagentId) ?? [];
        const live = liveToolPartsBySubagentId?.get(section.subagentId) ?? [];
        const waiting = live.some(isPendingApproval);
        const stateWord = waiting
          ? "Needs approval"
          : outcomeWord(section.status, section.outcome);
        const answer = panelAnswerForSection(section);
        const served = section.attribution?.servedModelLabel;
        return (
          <div
            key={section.subagentId}
            className="g-d-w"
            data-testid="subagent-row"
            data-subagent-id={section.subagentId}
          >
            <span className={`g-d-g ${waiting ? "mute" : toneClass(section)}`}>
              {waiting ? (
                <CircleDashed aria-hidden className="size-5" />
              ) : (
                <OutcomeIcon
                  status={section.status}
                  outcome={section.outcome}
                />
              )}
            </span>
            <span style={{ minWidth: 0 }}>
              <span className="g-d-w-title" data-testid="subagent-label">
                {section.label}
              </span>
              <span className="g-d-w-sub">
                {roleLabel(section.role)} · {stateWord}
              </span>
              <span hidden data-testid="subagent-role-badge">
                {roleLabel(section.role)}
              </span>
              {section.status === "done" && served ? (
                <span
                  className="g-d-w-model"
                  data-testid="subagent-served-model"
                  title={
                    section.attribution?.providerLabel
                      ? `${served} · ${section.attribution.providerLabel}`
                      : served
                  }
                >
                  {served}
                </span>
              ) : null}
              {showDetail ? (
                <>
                  {section.reasoning ? (
                    <p className="g-d-lead">{section.reasoning}</p>
                  ) : null}
                  {answer ? <p className="g-d-lead">{answer}</p> : null}
                  {searches.length > 0 ? (
                    <div data-testid="subagent-row-web-search">
                      {searches.map((group, idx) => (
                        <WebSearchPanelGlass
                          key={`${section.subagentId}-web-search-${idx}`}
                          group={group}
                        />
                      ))}
                    </div>
                  ) : null}
                  {tools.map((group, idx) => (
                    <ToolGroupPanelGlass
                      key={`${section.subagentId}-tools-${idx}`}
                      group={group}
                      onDecision={onToolDecision}
                      embedded
                    />
                  ))}
                  {live.filter((part) => !isPendingApproval(part)).map((part, idx) => (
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
                </>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function ResearchPaneBody({ research }: { research: ResearchData }) {
  return (
    <>
      {research.runCost ? <RunCostMeterGlass runCost={research.runCost} /> : null}
      {research.panelWebSearchGroups.map((group, idx) => (
        <WebSearchPanelGlass key={`panel-web-search-${idx}`} group={group} />
      ))}
      {research.panelToolGroups.map((group, idx) => (
        <ToolGroupPanelGlass
          key={`panel-tools-${idx}`}
          group={group}
          onDecision={research.onToolDecision}
          embedded
        />
      ))}
      {research.panelLiveToolParts.filter((part) => !isPendingApproval(part)).map((part, idx) => (
        <ToolPartViewGlass
          key={
            part.type === "tool_call"
              ? `call-${part.id}`
              : `result-${part.toolCallId}-${idx}`
          }
          part={part}
          onDecision={research.onToolDecision}
          embedded
        />
      ))}
      <ResearchWorkerList
        sections={research.sections}
        webSearchBySubagentId={research.webSearchBySubagentId}
        toolGroupsBySubagentId={research.toolGroupsBySubagentId}
        liveToolPartsBySubagentId={research.liveToolPartsBySubagentId}
        onToolDecision={research.onToolDecision}
        showDetail
      />
    </>
  );
}

function toneClass(section: SubagentSection): string {
  if (section.status === "running") return "";
  const resolved = section.outcome ?? "succeeded";
  switch (resolved) {
    case "failed":
      return "bad";
    case "cancelled":
    case "budget_cancelled":
    case "stopped":
      return "mute";
    case "succeeded":
      return "ok";
    default: {
      const _exhaustive: never = resolved;
      return _exhaustive;
    }
  }
}

function OutcomeIcon({
  status,
  outcome,
}: {
  status: "running" | "done";
  outcome?: SubagentOutcome;
}) {
  if (status === "running") {
    return (
      <Loader2
        aria-hidden
        className="size-[18px] motion-safe:animate-spin"
      />
    );
  }
  const resolved: SubagentOutcome = outcome ?? "succeeded";
  switch (resolved) {
    case "failed":
      return (
        <XCircle
          aria-hidden
          data-testid="subagent-outcome-failed"
          className="size-5"
        />
      );
    case "cancelled":
    case "budget_cancelled":
    case "stopped":
      return (
        <CircleMinus
          aria-hidden
          data-testid="subagent-outcome-cancelled"
          className="size-5"
        />
      );
    case "succeeded":
      return (
        <CheckCircle2
          aria-hidden
          data-testid="subagent-outcome-succeeded"
          className="size-5"
        />
      );
    default: {
      const _exhaustive: never = resolved;
      return _exhaustive;
    }
  }
}

export function RunCostMeterGlass({
  runCost,
  unfinished = false,
}: {
  runCost: RunCostState;
  // The run can still spend, so the figure is not the final one.
  unfinished?: boolean;
}) {
  const isEstimate =
    unfinished ||
    runCost.confidence === "estimate" ||
    runCost.phase === "plan";
  const prefix = isEstimate ? "Est. " : "";
  const pct =
    runCost.capUsd > 0
      ? Math.min(100, (runCost.subtotalUsd / runCost.capUsd) * 100)
      : 0;
  return (
    <>
      <div
        className="g-d-meter"
        role="meter"
        aria-label="Run cost"
        aria-valuemin={0}
        aria-valuemax={runCost.capUsd}
        aria-valuenow={runCost.subtotalUsd}
        data-testid="run-cost-meter"
        data-confidence={runCost.confidence ?? "exact"}
        data-phase={runCost.phase ?? "final"}
      >
        <i style={{ width: `${pct}%` }} />
      </div>
      <p className="g-d-cost">
        {prefix}
        {formatUsdMeter(runCost.subtotalUsd)}
        {runCost.capUsd > 0 ? ` of ${formatUsdMeter(runCost.capUsd)} cap` : ""}
      </p>
    </>
  );
}

export function SubagentPanelGlass({
  current: Current,
  sections: rawSections,
  runCost = null,
  panelWebSearchGroups = [],
  webSearchBySubagentId,
  panelToolGroups = [],
  toolGroupsBySubagentId,
  panelLiveToolParts = [],
  liveToolPartsBySubagentId,
  onToolDecision,
}: ComponentProps<typeof SubagentPanel> & {
  current?: ComponentType<ComponentProps<typeof SubagentPanel>>;
}) {
  void Current;
  const shell = useGlassShell();
  const layout = useLayout({ detailsOpen: shell?.detailsOpen ?? false });
  const sections = rawSections.map((s) => ({
    ...s,
    label: stripToolMarkup(s.label),
    reasoning: stripToolMarkup(s.reasoning),
    answer: stripToolMarkup(s.answer),
  }));
  const running = sections.some((s) => s.status === "running");
  const finished = sections.length > 0 && !running;
  const wideFinished = finished && layout.mode === "wide" && shell !== null;
  // Follows the run until the person opens or closes it themselves.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const owner = useAnswerId();
  const ownsPane = useOwnsPane(owner);
  const research: ResearchData = {
    sections,
    runCost,
    panelWebSearchGroups,
    webSearchBySubagentId: webSearchBySubagentId ?? new Map(),
    panelToolGroups,
    toolGroupsBySubagentId: toolGroupsBySubagentId ?? new Map(),
    panelLiveToolParts,
    liveToolPartsBySubagentId: liveToolPartsBySubagentId ?? new Map(),
    onToolDecision,
  };
  const liveParts = [
    ...panelLiveToolParts,
    ...[...research.liveToolPartsBySubagentId.values()].flat(),
  ];
  // With no worker, the plan or question card and the answer say it all. Keep
  // the card for a failure, a budget stop, or a search or tool shown nowhere
  // else.
  const noResearch =
    !running &&
    sections.every(
      (s) =>
        (s.role === "orchestrator" || s.role === "aggregator") &&
        s.outcome !== "failed",
    ) &&
    !runCost?.budgetHalted &&
    liveParts.length === 0 &&
    panelWebSearchGroups.length === 0 &&
    panelToolGroups.length === 0 &&
    research.webSearchBySubagentId.size === 0 &&
    research.toolGroupsBySubagentId.size === 0;
  const shown = sections.length > 0 && !noResearch;
  useAnswerPart(owner, shell && shown ? { research } : null);
  if (!shown) return null;

  const workers = sections.filter((s) => s.role === "worker").length;
  const workerLabel = running
    ? `${sections.filter((s) => s.status === "running").length} running`
    : workers > 0
      ? `${workers} worker${workers === 1 ? "" : "s"}`
      : "";
  const expanded = wideFinished
    ? Boolean(shell?.detailsOpen) && ownsPane
    : (toggled ?? running);

  return (
    <div data-testid="subagent-panel" className="g-d-block">
      <span hidden data-glass-mount="subagent-panel-glass" />
      <button
        type="button"
        className="g-d-stp"
        data-testid="subagent-panel-trigger"
        aria-expanded={expanded}
        onClick={(event) => {
          if (wideFinished && shell) {
            if (expanded) {
              shell.setDetailsOpen(false);
              return;
            }
            rememberPaneOpener(event.currentTarget);
            openPane(owner);
            shell.setDetailsOpen(true);
            return;
          }
          setToggled(!expanded);
        }}
      >
        <span className="sb" style={{ fontWeight: 600 }}>
          Deep Research
        </span>
        <span className="g-d-grow">{workerLabel}</span>
        <ChevronRight aria-hidden className="g-d-chev size-4" />
      </button>
      {runCost ? (
        <RunCostMeterGlass
          runCost={runCost}
          unfinished={running || liveParts.some(isPendingApproval)}
        />
      ) : null}
      {onToolDecision
        ? liveParts.filter(isPendingApproval).map((part) =>
            part.type === "tool_call" ? (
              <ToolPartViewGlass
                key={part.id}
                part={part}
                onDecision={onToolDecision}
              />
            ) : null,
          )
        : null}
      {expanded && !wideFinished ? (
        <ResearchPaneBody research={{ ...research, runCost: null }} />
      ) : null}
    </div>
  );
}
