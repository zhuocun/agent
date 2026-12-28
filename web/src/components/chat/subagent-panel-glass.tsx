"use client";

import { useState, type ComponentProps, type ComponentType } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  CircleMinus,
  Loader2,
  XCircle,
} from "lucide-react";

import {
  openResearchPane,
  readAnswerSources,
  rememberPaneOpener,
  type ResearchLiveToolPart,
  type ResearchPaneState,
  type ResearchToolDecision,
} from "@/components/chat/sources-panel-glass";
import type { SubagentPanel, SubagentSection } from "@/components/chat/subagent-panel";
import { ToolGroupPanelGlass } from "@/components/chat/tool-group-panel-glass";
import { ToolPartViewGlass } from "@/components/chat/tool-part-glass";
import { WebSearchPanelGlass } from "@/components/chat/web-search-panel-glass";
import { useGlassShell } from "@/lib/glass-shell-context";
import { formatUsdMeter } from "@/lib/money";
import { panelAnswerForSection } from "@/lib/agentic-layout";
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

function workerCount(sections: SubagentSection[]): number {
  const workers = sections.filter((s) => s.role === "worker").length;
  return workers > 0 ? workers : sections.length;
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

export function glassPartialCopy(
  runCost: RunCostState | null,
  sections: SubagentSection[],
): string | null {
  if (runCost?.budgetHalted) {
    return "Partial answer. Stopped early to stay within the run budget.";
  }
  const failedWorkers =
    runCost?.failedWorkerCount ??
    sections.filter((s) => s.role === "worker" && s.outcome === "failed").length;
  if (failedWorkers > 0) {
    return `Partial answer. ${failedWorkers} worker${
      failedWorkers === 1 ? "" : "s"
    } failed.`;
  }
  const stopped = sections.some((s) => {
    const outcome = s.outcome;
    return (
      outcome === "stopped" ||
      outcome === "cancelled" ||
      outcome === "budget_cancelled"
    );
  });
  if (stopped) return "Partial answer. You stopped the run.";
  if (runCost?.partial) {
    return "Partial answer. Some research steps did not finish.";
  }
  return null;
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
        const answer = panelAnswerForSection(section);
        const served = section.attribution?.servedModelLabel;
        return (
          <div
            key={section.subagentId}
            className="g-d-w"
            data-testid="subagent-row"
            data-subagent-id={section.subagentId}
          >
            <span className={`g-d-g ${toneClass(section)}`}>
              <OutcomeIcon status={section.status} outcome={section.outcome} />
            </span>
            <span style={{ minWidth: 0 }}>
              <span className="g-d-w-title" data-testid="subagent-label">
                {section.label}
              </span>
              <span className="g-d-w-sub">
                {roleLabel(section.role)} · {outcomeWord(section.status, section.outcome)}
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
                  {live.map((part, idx) => (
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

export function ResearchPaneBody({ pane }: { pane: ResearchPaneState }) {
  return (
    <>
      {pane.runCost ? <RunCostMeterGlass runCost={pane.runCost} /> : null}
      {pane.panelWebSearchGroups.map((group, idx) => (
        <WebSearchPanelGlass key={`panel-web-search-${idx}`} group={group} />
      ))}
      {pane.panelToolGroups.map((group, idx) => (
        <ToolGroupPanelGlass
          key={`panel-tools-${idx}`}
          group={group}
          onDecision={pane.onToolDecision}
          embedded
        />
      ))}
      {pane.panelLiveToolParts.map((part, idx) => (
        <ToolPartViewGlass
          key={
            part.type === "tool_call"
              ? `call-${part.id}`
              : `result-${part.toolCallId}-${idx}`
          }
          part={part}
          onDecision={pane.onToolDecision}
          embedded
        />
      ))}
      <ResearchWorkerList
        sections={pane.sections}
        webSearchBySubagentId={pane.webSearchBySubagentId}
        toolGroupsBySubagentId={pane.toolGroupsBySubagentId}
        liveToolPartsBySubagentId={pane.liveToolPartsBySubagentId}
        onToolDecision={pane.onToolDecision}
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
        className="size-4 motion-safe:animate-spin"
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
          className="size-4"
        />
      );
    case "cancelled":
    case "budget_cancelled":
    case "stopped":
      return (
        <CircleMinus
          aria-hidden
          data-testid="subagent-outcome-cancelled"
          className="size-4"
        />
      );
    case "succeeded":
      return (
        <CheckCircle2
          aria-hidden
          data-testid="subagent-outcome-succeeded"
          className="size-4"
        />
      );
    default: {
      const _exhaustive: never = resolved;
      return _exhaustive;
    }
  }
}

export function RunCostMeterGlass({ runCost }: { runCost: RunCostState }) {
  const isEstimate =
    runCost.confidence === "estimate" || runCost.phase === "plan";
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
  const [phoneOpen, setPhoneOpen] = useState(running);
  if (sections.length === 0) return null;

  const workers = workerCount(sections);
  const workerLabel = running
    ? `${sections.filter((s) => s.status === "running").length} running`
    : `${workers} worker${workers === 1 ? "" : "s"}`;
  const expanded = wideFinished ? Boolean(shell?.detailsOpen) : phoneOpen || running;

  const paneDetail = {
    panelWebSearchGroups,
    webSearchBySubagentId,
    panelToolGroups,
    toolGroupsBySubagentId,
    panelLiveToolParts,
    liveToolPartsBySubagentId,
    onToolDecision,
  };
  const partialNote = shell ? glassPartialCopy(runCost, sections) : null;

  return (
    <div data-testid="subagent-panel" className="g-d-block">
      <span hidden data-glass-mount="subagent-panel-glass" />
      {partialNote ? (
        <p
          role="status"
          data-testid="partial-synthesis-warning"
          className="g-d-note"
        >
          <AlertTriangle aria-hidden className="size-5" />
          <span>{partialNote}</span>
        </p>
      ) : null}
      <button
        type="button"
        className="g-d-stp"
        data-testid="subagent-panel-trigger"
        aria-expanded={expanded}
        onClick={() => {
          if (wideFinished && shell) {
            if (shell.detailsOpen) {
              shell.setDetailsOpen(false);
              return;
            }
            rememberPaneOpener();
            openResearchPane(sections, runCost, readAnswerSources(), paneDetail);
            shell.setDetailsOpen(true);
            return;
          }
          setPhoneOpen((open) => !open);
        }}
      >
        <span className="sb" style={{ fontWeight: 600 }}>
          Deep Research
        </span>
        <span className="g-d-grow">{workerLabel}</span>
        <ChevronRight aria-hidden className="g-d-chev size-4" />
      </button>
      {runCost ? <RunCostMeterGlass runCost={runCost} /> : null}
      {expanded && !wideFinished ? (
        <ResearchPaneBody
          pane={{
            kind: "research",
            ownerKey: "",
            sources: [],
            highlightId: null,
            sections,
            runCost: null,
            ...paneDetail,
            webSearchBySubagentId: webSearchBySubagentId ?? new Map(),
            toolGroupsBySubagentId: toolGroupsBySubagentId ?? new Map(),
            liveToolPartsBySubagentId: liveToolPartsBySubagentId ?? new Map(),
          }}
        />
      ) : null}
    </div>
  );
}
