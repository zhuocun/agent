"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
} from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Brain,
  CircleStop,
  Loader2,
  RotateCcw,
} from "lucide-react";

import type { AssistantMessage } from "@/components/chat/assistant-message";
import {
  assistantAnswerCurrents,
  type AssistantMessageProps,
} from "@/components/chat/assistant-message-slotted";
import { AttributionRowGlass } from "@/components/chat/attribution-row-glass";
import { FollowUpChipsGlass } from "@/components/chat/follow-up-chips-glass";
import { MarkdownRendererGlass } from "@/components/chat/markdown-renderer-glass";
import { MessageActionsGlass } from "@/components/chat/message-actions-glass";
import { ReasoningPanelGlass } from "@/components/chat/reasoning-panel-glass";
import {
  ResearchAnswerParts,
  ResearchAnswerPartsProvider,
} from "@/components/chat/research-answer-seam";
import { TypingIndicatorGlass } from "@/components/chat/typing-indicator-glass";
import { UngroundedMarkerGlass } from "@/components/chat/ungrounded-marker-glass";
import { type SourcesPanelHandle } from "@/components/chat/sources-panel";
import { type SubagentSection } from "@/components/chat/subagent-panel";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { postModerationAppeal, type ApiError, type ErrorActionPayload } from "@/lib/apiClient";
import type { RunCostState } from "@/lib/stream-client";
import {
  buildAgenticPanelLayout,
  buildSubagentSectionsFromParts,
  buildSubagentRoleById,
  collectGlobalSourceItems,
  deriveAgenticRunSummary,
  deriveRunCostFromParts,
  hasToolOrSubagentActivity,
  isNestedToolGroup,
  isNestedWebSearchGroup,
  resolveMainBubbleText,
  resolveSourcesForTextPart,
  shouldRenderTextInMainBubble,
  shouldShowSourcesInMainPanel,
} from "@/lib/agentic-layout";
import { cn } from "@/lib/utils";
import { EMPTY_REPLY_FALLBACK_COPY } from "@/lib/empty-reply";
import { shouldShowUngroundedMarker } from "@/lib/ungrounded-marker";
import type { MessagePart } from "@/lib/types";
import type { ToolGroup, WebSearchGroup } from "@/lib/tool-groups";

import "./answer-glass.css";

// Length above which the error body collapses into an expandable Details
// disclosure. Short bodies sit inline next to the chip; longer bodies (full
// sentences, links, etc.) would dominate the message footer otherwise.
const ERROR_BODY_INLINE_MAX = 80;

// Calm, non-judgmental language for a SAFETY_BLOCKED turn. The BE envelope's
// `meta.source` says WHICH input tripped the rule; `meta.reasonCode` is the
// category. Never a silent/generic block — we always say the why.
function safetySourceLabel(source?: string): string {
  switch (source) {
    case "message":
      return "your message";
    case "attachment":
      return "an attachment";
    case "custom_instructions":
      return "your custom instructions";
    default:
      return "your input";
  }
}

function safetyReasonLabel(reasonCode?: string): string {
  switch (reasonCode) {
    case "configured_blocklist":
      return "matched a content safety rule";
    default:
      return reasonCode
        ? `matched a safety rule (${reasonCode})`
        : "matched a safety rule";
  }
}

function metaString(
  meta: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = meta?.[key];
  return typeof value === "string" ? value : undefined;
}

export function AssistantMessageGlass({
  current: Current,
  currents = assistantAnswerCurrents,
  message,
  status,
  reasoningStreaming,
  canBranch,
  isBranching,
  canRegenerate,
  canContinue,
  isAwaitingApproval,
  onBranch,
  onRegenerate,
  onErrorRetry,
  onRegenerateWith,
  regenerateOptions,
  onContinue,
  onToolDecision,
  onFeedback,
  onFollowUp,
  showFollowUps,
  onMemoryOpen,
  onViewSpend,
  defaultReasoningOpen = false,
  error,
  onOpenSettings,
  onDismissError,
  liveSubagents,
  liveRunCost = null,
  agenticCoercion = null,
  requireSearchRanForUngrounded = true,
}: AssistantMessageProps & {
  current: ComponentType<ComponentProps<typeof AssistantMessage>>;
  currents?: typeof assistantAnswerCurrents;
}) {
  void Current;
  const MarkdownView = MarkdownRendererGlass;
  const ReasoningView = ReasoningPanelGlass;
  const AttributionView = AttributionRowGlass;
  const ActionsView = MessageActionsGlass;
  const FollowUpView = FollowUpChipsGlass;
  const UngroundedView = UngroundedMarkerGlass;
  const TypingView = TypingIndicatorGlass;
  const WebSearchView = ResearchAnswerParts.WebSearchPanel;
  const ToolGroupView = ResearchAnswerParts.ToolGroupPanel;
  const ToolPartViewSlot = ResearchAnswerParts.ToolPartView;
  const SourcesView = ResearchAnswerParts.SourcesPanel;
  const SubagentView = ResearchAnswerParts.SubagentPanel;
  // Agentic mode: per-subagent sections for the SubagentPanel. Live activity
  // (the streaming bubble) wins — it carries accurate running/done status;
  // otherwise derive from the persisted layout (`subagent` marker opens a
  // section, tagged reasoning/text fill it, status settles to "done").
  const subagentSections = useMemo<SubagentSection[]>(() => {
    if (liveSubagents && liveSubagents.length > 0) return liveSubagents;
    return buildSubagentSectionsFromParts(message.parts);
  }, [liveSubagents, message.parts]);

  const runCost = useMemo<RunCostState | null>(() => {
    if (liveRunCost) return liveRunCost;
    return deriveRunCostFromParts(message.parts);
  }, [liveRunCost, message.parts]);

  const partialSummary = useMemo(
    () => deriveAgenticRunSummary(message.parts, liveRunCost, status),
    [message.parts, liveRunCost, status],
  );

  const agenticLayout = useMemo(
    () => buildAgenticPanelLayout(message.parts),
    [message.parts],
  );
  const {
    renderedParts,
    firstSubagentIdx,
    nestInPanel: nestWebSearchInPanel,
    webSearchLayout,
    toolLayout,
  } = agenticLayout;

  const work = useMemo(
    () =>
      collectAnswerWork(renderedParts, {
        nestInPanel: nestWebSearchInPanel,
        nestedToolParts: toolLayout.nestedParts,
      }),
    [renderedParts, nestWebSearchInPanel, toolLayout.nestedParts],
  );

  const subagentRoleById = useMemo(
    () => buildSubagentRoleById(message.parts),
    [message.parts],
  );

  const { effectiveAnswerText } = useMemo(
    () => resolveMainBubbleText(message.parts),
    [message.parts],
  );

  // Source list for citation chips: prefer main-answer / untagged sources,
  // else merge all source parts by global id (B12).
  const sourceItems = useMemo(() => {
    const roles = buildSubagentRoleById(message.parts);
    const main = message.parts.find(
      (p): p is Extract<MessagePart, { type: "sources" }> =>
        p.type === "sources" && shouldShowSourcesInMainPanel(p, roles),
    );
    if (main && main.items.length > 0) return main.items;
    return collectGlobalSourceItems(message.parts);
  }, [message.parts]);
  const sourcesPanelRef = useRef<SourcesPanelHandle>(null);

  const hasContent = message.parts.some(
    (p) =>
      ((p.type === "text" || p.type === "reasoning") && p.text.length > 0) ||
      // A subagent marker means orchestration activity is on screen (the
      // panel), so the typing indicator should yield even before any tagged
      // text lands.
      p.type === "subagent",
  );

  // Defensive fallback trigger: an agentic/tool turn can settle with tool runs
  // and/or subagent activity on screen but no written answer text (the model
  // stopped after the last tool round without emitting a synthesis). Rather
  // than leave the bubble looking blank below the panels, surface a calm note
  // so the turn still reads as finished. Only counts main-body text — a turn
  // whose only text lives inside subagent worker rows still has no top-level
  // answer.
  const hasToolOrSubagentActivityOnTurn = useMemo(
    () => hasToolOrSubagentActivity(message.parts),
    [message.parts],
  );
  const showTyping = status === "submitted" || (status === "streaming" && !hasContent);
  const isDone = status === "done";
  const isStopped = status === "stopped";
  const isErrored = status === "error";
  // A failed Continue keeps the stopped partial and attaches the error, so the
  // footer must show even while the turn stays stopped and Continue remains.
  const showError = isErrored || (isStopped && !!error);
  // Final-as-in-non-streaming: done | stopped | error | awaiting_approval all
  // surface interactive chrome. awaiting_approval is a HITL pause — streaming
  // has stopped and controls are ready, so aria-busy must be false (C-007).
  const isFinal =
    isDone || isStopped || isErrored || status === "awaiting_approval";

  // Tap-to-activate the message toolbar on touch surfaces. On hover-capable
  // pointers we leave the desktop hover idiom alone (group-hover/msg reveals
  // the toolbar), so the click handler is a no-op there to keep the existing
  // behavior pixel-identical for desktop and avoid sticky-after-hover UX.
  // Per-message local state keeps the wiring contained: tapping a different
  // bubble simply activates that one without coordinating with siblings.
  const [active, setActive] = useState(false);
  const handleToggleActive = useCallback((e: React.MouseEvent) => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    if (!window.matchMedia("(hover: none)").matches) return;
    const target = e.target as HTMLElement | null;
    // Ignore taps that land on interactive children (toolbar buttons, links,
    // tool-call controls, the dropdown trigger). Those run their own handler
    // and shouldn't double-toggle the toolbar's visibility.
    if (
      target?.closest(
        "button, a, [role='button'], [role='menuitem'], [role='menuitemcheckbox'], textarea, input, select, [contenteditable='true']",
      )
    ) {
      return;
    }
    setActive((v) => !v);
  }, []);

  return (
    <ResearchAnswerPartsProvider
      value={{
        sourcesPanel: currents.sourcesPanel,
        subagentPanel: currents.subagentPanel,
        toolGroupPanel: currents.toolGroupPanel,
        toolPartView: currents.toolPartView,
        webSearchPanel: currents.webSearchPanel,
      }}
    >
    <div
      className="g-answer group/msg break-words"
      role="article"
      aria-label="Assistant"
      aria-busy={!isFinal}
      // E2E target: a stable hook for the assistant bubble so streaming
      // tests can `locator('[data-testid="assistant-message"]').last()` for
      // the in-flight turn without depending on the aria-label.
      data-testid="assistant-message"
      data-status={status}
      data-active={active ? "true" : undefined}
      onClick={handleToggleActive}
    >
      <span hidden data-glass-mount="assistant-message-glass" />
      {showTyping ? <TypingView current={currents.typingIndicator} /> : null}

      {agenticCoercion ? (
        <p
          role="status"
          data-testid="agentic-coercion-callout"
          className="rounded-lg border border-warning-foreground/20 bg-warning px-3 py-2 ui-caption text-warning-foreground"
        >
          Deep Research needs Pro or your own API key — ran as a single agent
          instead.
        </p>
      ) : null}

      {partialSummary ? (
        <p
          role="status"
          data-testid="partial-synthesis-warning"
          className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-warning-foreground/20 bg-warning px-2.5 py-1 ui-caption text-warning-foreground"
        >
          <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
          {partialSummary.budgetHalted
            ? "Partial answer — stopped early to stay within the run budget."
            : partialSummary.failedWorkers > 0
              ? `Partial answer — ${partialSummary.failedWorkers} worker${
                  partialSummary.failedWorkers === 1 ? "" : "s"
                } failed.`
              : "Partial answer — some research steps did not finish."}
        </p>
      ) : null}

      {work.hasLine || reasoningStreaming ? (
        <ReasoningView
          current={currents.reasoningPanel}
          text={work.reasoningText}
          durationSec={work.durationSec}
          isStreaming={!!reasoningStreaming}
          defaultOpen={defaultReasoningOpen}
          searchCount={work.searchCount}
          failedSearchCount={work.failedSearchCount}
          approvedCount={work.approvedCount}
          deniedCount={work.deniedCount}
        >
          {work.searchGroups.map((group, index) => (
            <WebSearchView
              key={`search-${index}`}
              group={group}
              embedded
              onDecision={isAwaitingApproval ? onToolDecision : undefined}
            />
          ))}
          {work.toolGroups.map((group, index) => (
            <ToolGroupView
              key={`tool-group-${index}`}
              group={group}
              embedded
              onDecision={isAwaitingApproval ? onToolDecision : undefined}
            />
          ))}
          {work.settledTools.map((part, index) => (
            <ToolPartViewSlot
              key={`tool-${index}`}
              part={part}
              onDecision={isAwaitingApproval ? onToolDecision : undefined}
            />
          ))}
        </ReasoningView>
      ) : (
        <ReasoningView
          current={currents.reasoningPanel}
          text=""
          isStreaming={false}
        />
      )}

      {renderedParts.map((part, idx) => {
        if (part.type === "web_search_group") {
          return null;
        }
        if (part.type === "tool_group") {
          return null;
        }
        if (part.type === "subagent") {
          // The panel covers ALL sections; render it once at the first marker.
          return idx === firstSubagentIdx ? (
            <SubagentView
              key={idx}
              sections={subagentSections}
              runCost={runCost}
              panelWebSearchGroups={webSearchLayout.panelLevel}
              webSearchBySubagentId={webSearchLayout.bySubagentId}
              panelToolGroups={toolLayout.panelLevel}
              toolGroupsBySubagentId={toolLayout.bySubagentId}
              panelLiveToolParts={toolLayout.panelLevelLiveToolParts}
              liveToolPartsBySubagentId={toolLayout.liveToolPartsBySubagentId}
              onToolDecision={isAwaitingApproval ? onToolDecision : undefined}
            />
          ) : null;
        }
        if (part.type === "reasoning") {
          return null;
        }
        if (part.type === "text") {
          // Subagent-tagged text: only the main (primary/aggregator) answer
          // renders as the markdown body; worker text stays panel-only.
          if (
            part.subagentId != null &&
            !shouldRenderTextInMainBubble(part, subagentRoleById)
          ) {
            return null;
          }
          const textSources = resolveSourcesForTextPart(message.parts, part);
          return part.text ? (
            <div key={idx} data-testid="assistant-answer">
              <MarkdownView
                current={currents.markdownRenderer}
                sources={textSources.length > 0 ? textSources : sourceItems}
                onCitationClick={(id) =>
                  sourcesPanelRef.current?.revealSource(id)
                }
              >
                {part.text}
              </MarkdownView>
            </div>
          ) : null;
        }
        if (part.type === "status") {
          // Per-subagent status lives with the worker section; skip flat render.
          if (part.subagentId) return null;
          return <StatusLine key={idx} label={part.label} state={part.state} />;
        }
        if (part.type === "sources") {
          // B12: show untagged OR main-answer (primary/aggregator) sources —
          // skip worker-tagged lists (those stay with the panel / FE-001).
          if (!shouldShowSourcesInMainPanel(part, subagentRoleById)) {
            return null;
          }
          // Rendered AFTER the answer text (the part ordering — text then
          // sources — is established upstream in chat-thread.tsx). Honesty rule:
          // an empty list with `requested` is the ungrounded
          // state — show the calm "Answered without live sources" chip instead
          // of an (empty) sources panel. A non-requested empty list renders
          // nothing (SourcesPanel already no-ops on empty).
          if (part.items.length === 0) {
            return shouldShowUngroundedMarker(
              part,
              message.parts,
              requireSearchRanForUngrounded,
            ) ? (
              <UngroundedView key={idx} current={currents.ungroundedMarker} />
            ) : null;
          }
          return (
            <SourcesView key={idx} ref={sourcesPanelRef} items={part.items} />
          );
        }
        if (part.type === "tool_call" || part.type === "tool_result") {
          // A subagent-tagged lone settled run was folded into a single-run
          // group nested in the panel (`toolLayout.nestedParts`); skip its flat
          // render so it doesn't double up. Untagged lone runs aren't in the set
          // and still render in place.
          if (toolLayout.nestedParts.has(part)) return null;
          if (!isPendingAnswerTool(part)) return null;
          return (
            <ToolPartViewSlot
              key={idx}
              part={part}
              // Only the trailing paused turn gets live approve/deny controls;
              // ToolPartView further narrows to the pending tool_call part.
              onDecision={isAwaitingApproval ? onToolDecision : undefined}
            />
          );
        }
        if (part.type === "agentic_run_summary") {
          // Surfaced once above via `partialSummary` chip (FE-015).
          return null;
        }
        if (part.type === "attachment") {
          return null;
        }
        return null;
      })}

      {status === "streaming" && effectiveAnswerText.trim() ? (
        <div className="g-think g-think-tail" aria-hidden>
          <Loader2 className="size-4 motion-safe:animate-spin" />
        </div>
      ) : null}

      {isDone && hasToolOrSubagentActivityOnTurn && !effectiveAnswerText.trim() ? (
        // Layer 5 last resort: a turn settled with tool/subagent activity but no
        // written main answer (most often a pre-fix persisted transcript the
        // backend can't retroactively repair). Rather than dead-end on a bare
        // note, offer a one-click Regenerate when the thread can regenerate.
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1"
          data-testid="assistant-empty-fallback"
        >
          <p className="ui-body text-muted-foreground">
            {EMPTY_REPLY_FALLBACK_COPY}
          </p>
          {canRegenerate && onRegenerate ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRegenerate}
              className="rounded-full px-4 [@media(hover:none)]:min-h-11"
              data-testid="assistant-empty-regenerate"
            >
              <RotateCcw aria-hidden />
              <span>Regenerate</span>
            </Button>
          ) : null}
        </div>
      ) : null}

      {showError ? (
        <ErrorFooter
          error={error}
          onRetry={
            onErrorRetry === null ? undefined : (onErrorRetry ?? onRegenerate)
          }
          onOpenSettings={onOpenSettings}
          onDismissError={onDismissError}
        />
      ) : null}

      {isFinal && (!isErrored || effectiveAnswerText.trim()) ? (
        <div className="space-y-2 pt-1">
          {/* Single-row footer: the always-visible metadata byline
              (served-model attribution, MemoryUsed / Stopped indicators —
              one shared grammar) sits left; the
              hover-revealed action toolbar is pushed right by ml-auto. Each
              metadata child is guarded on its own so the row degrades cleanly
              to just the toolbar when there's no attribution. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {message.attribution ? (
              <AttributionView
                current={currents.attributionRow}
                attribution={message.attribution}
              />
            ) : null}
            {message.attribution?.memoryApplied ? (
              <MemoryUsedChip
                count={message.attribution.memoryApplied}
                onOpen={onMemoryOpen}
              />
            ) : null}
            {isStopped ? <StoppedChip /> : null}
            {/* iOS-native progressive disclosure, scoped to the action cluster
                only (metadata stays visible at rest): hidden at rest on md+
                pointer-fine, revealed on hover/focus/active. Tap-to-activate
                (handleToggleActive) still toggles group-data-[active=true] on
                coarse pointers for parity with the hover path. Opacity-only
                transition — pointer-events stay auto so toolbar buttons remain
                hit-testable without a prior synthetic hover. */}
            <div className="ml-auto flex flex-wrap items-center gap-2 opacity-100 transition-opacity focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/msg:opacity-100 group-data-[active=true]/msg:opacity-100">
              <ActionsView
                current={currents.messageActions}
                text={effectiveAnswerText}
                feedback={message.feedback ?? null}
                canBranch={canBranch}
                isBranching={isBranching}
                canRegenerate={canRegenerate}
                canContinue={canContinue && isStopped}
                onBranch={onBranch}
                onRegenerate={onRegenerate}
                onRegenerateWith={onRegenerateWith}
                regenerateOptions={regenerateOptions}
                onContinue={onContinue}
                onFeedback={onFeedback}
                onViewSpend={onViewSpend}
              />
            </div>
          </div>
          {/* Heuristic follow-up chips (T11): only on the trailing, cleanly
              finished turn so a long thread doesn't sprout suggestions under
              every answer. Stopped/errored turns are excluded — they aren't a
              settled answer to follow up on. */}
          {isDone && showFollowUps && onFollowUp && effectiveAnswerText.trim() ? (
            <FollowUpView
              current={currents.followUpChips}
              askedOnly
              text={effectiveAnswerText}
              onSelect={onFollowUp}
            />
          ) : (
            <FollowUpView
              current={currents.followUpChips}
              askedOnly
              text=""
              onSelect={() => undefined}
            />
          )}
        </div>
      ) : (
        <FollowUpView
          current={currents.followUpChips}
          askedOnly
          text=""
          onSelect={() => undefined}
        />
      )}
    </div>
    </ResearchAnswerPartsProvider>
  );
}

const PLAN_TOOL_NAMES = new Set([
  "agentic_plan_approval",
  "agentic_plan_clarify",
]);

function isPendingAnswerTool(
  part: Extract<MessagePart, { type: "tool_call" | "tool_result" }>,
): boolean {
  if (PLAN_TOOL_NAMES.has(part.name)) return true;
  const status =
    part.status ?? (part.type === "tool_result" ? "succeeded" : "pending");
  return (
    status === "pending" ||
    status === "running" ||
    status === "awaiting_approval" ||
    part.approvalState === "pending"
  );
}

function collectAnswerWork(
  parts: readonly (
    | MessagePart
    | ToolGroup
    | WebSearchGroup
  )[],
  opts: {
    nestInPanel: boolean;
    nestedToolParts: ReadonlySet<MessagePart>;
  },
): {
  hasLine: boolean;
  reasoningText: string;
  durationSec?: number;
  searchGroups: WebSearchGroup[];
  toolGroups: ToolGroup[];
  settledTools: Extract<MessagePart, { type: "tool_call" | "tool_result" }>[];
  searchCount: number;
  failedSearchCount: number;
  approvedCount: number;
  deniedCount: number;
} {
  const searchGroups: WebSearchGroup[] = [];
  const toolGroups: ToolGroup[] = [];
  const settledTools: Extract<
    MessagePart,
    { type: "tool_call" | "tool_result" }
  >[] = [];
  let reasoningText = "";
  let durationSec: number | undefined;
  let approvedCount = 0;
  let deniedCount = 0;

  for (const part of parts) {
    if (part.type === "web_search_group") {
      if (isNestedWebSearchGroup(part, opts.nestInPanel)) continue;
      searchGroups.push(part);
      continue;
    }
    if (part.type === "tool_group") {
      if (isNestedToolGroup(part, opts.nestInPanel)) continue;
      toolGroups.push(part);
      for (const run of part.runs) {
        if (run.call?.approvalState === "approved") approvedCount += 1;
        if (run.call?.approvalState === "rejected") deniedCount += 1;
      }
      continue;
    }
    if (part.type === "reasoning") {
      if (part.subagentId) continue;
      reasoningText = part.text;
      durationSec = part.durationSec;
      continue;
    }
    if (part.type === "tool_call" || part.type === "tool_result") {
      if (opts.nestedToolParts.has(part)) continue;
      if (isPendingAnswerTool(part)) continue;
      settledTools.push(part);
      if (part.approvalState === "approved") approvedCount += 1;
      if (part.approvalState === "rejected") deniedCount += 1;
    }
  }

  const searchCount = searchGroups.reduce(
    (total, group) => total + group.runs.length,
    0,
  );
  const failedSearchCount = searchGroups.reduce(
    (total, group) => total + group.failedCount,
    0,
  );

  return {
    hasLine:
      Boolean(reasoningText) ||
      searchCount > 0 ||
      toolGroups.length > 0 ||
      settledTools.length > 0,
    reasoningText,
    durationSec,
    searchGroups,
    toolGroups,
    settledTools,
    searchCount,
    failedSearchCount,
    approvedCount,
    deniedCount,
  };
}

/** BE keeps the same label for active/done; the FE renders finished wording. */
export function formatStatusLabel(
  label: string,
  state: "active" | "done",
): string {
  if (state !== "done") return label;
  if (label === "Searching the web…") return "Searched the web";
  return label;
}

function StatusLine({ label, state }: { label: string; state: "active" | "done" }) {
  return (
    <div className="flex items-center gap-2 ui-body text-status-line">
      {state === "active" ? (
        <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden />
      ) : null}
      <span>{formatStatusLabel(label, state)}</span>
    </div>
  );
}

// "Stopped" indicator: shown when a turn was halted before it finished. Rendered
// INLINE (CircleStop glyph + muted text, no filled background) so it joins the
// SAME byline grammar as the attribution clauses (attribution-row.tsx) and the
// MemoryUsedChip — the footer carries zero filled chrome at rest, instead of
// mixing a bare typographic byline with a lone filled pill (the two-grammars
// regression W4 set out to fix). testid preserved.
function StoppedChip() {
  return (
    <div className="g-note" data-testid="stopped-chip">
      <span className="g-note-stop">
        <CircleStop aria-hidden size={20} />
      </span>
      <span className="g-note-sec">You stopped this response.</span>
    </div>
  );
}

// "Memory used here" indicator: shown when this turn injected saved facts.
// Turn-level (not per-fact) attribution is the v1 scope. Clicking opens the
// Memory manager so the user can review/edit exactly what the assistant can see.
function MemoryUsedChip({
  count,
  onOpen,
}: {
  count: number;
  onOpen?: () => void;
}) {
  const label = `Memory used here · ${count} ${count === 1 ? "fact" : "facts"}`;
  return (
    // Rendered INLINE (Brain glyph + muted text, no filled background) to match
    // the byline's BYOK/substitution/JSON clauses (attribution-row.tsx) so the
    // attribution row carries zero filled chrome at rest — a lone filled pill
    // next to a bare typographic byline was the regression to avoid. Stays a
    // <button> with its onClick/onOpen open contract, keyboard operability, and
    // testid intact.
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${label}. Open memory manager.`}
      data-testid="memory-used-chip"
      className="g-memory"
    >
      <Brain aria-hidden size={20} />
      <span>Memory used here</span>
    </button>
  );
}

function ErrorFooter({
  error,
  onRetry,
  onOpenSettings,
  onDismissError,
}: {
  error?: ApiError;
  onRetry?: () => void;
  onOpenSettings?: () => void;
  onDismissError?: () => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Fallback: when the envelope is absent (shouldn't happen — the
  // terminal handler always synthesizes one), keep a calm, non-empty surface
  // so the bubble still reads as "this errored" rather than going silent.
  const title = error?.title ?? "Message couldn't finish";
  const body = error?.body ?? "";
  // Destructive red is reserved for data-loss class errors.
  // ErrorSeverity = "info" | "warning" | "error" | "fatal" (apiClient.ts);
  // only "fatal" maps to the destructive token. Everything else — including
  // the common stream/network "error" severity — uses the warning role so
  // the chip reads as "couldn't finish", not "something is broken".
  const isDestructive = error?.severity === "fatal";
  const hasLongBody = body.length > ERROR_BODY_INLINE_MAX;
  const hasShortBody = body.length > 0 && !hasLongBody;

  // Rate-limit (429) cooldown: when the envelope carries `retryAfterMs`,
  // disable Retry and count down so the user can't immediately re-fire and
  // 429 again. `secondsLeft` ticks to 0, then Retry re-enables. When
  // `retryAfterMs` is absent, the countdown is inert and Retry stays generic.
  const retryAfterMs = error?.retryAfterMs;
  // Derive a fixed deadline from the first render that carries this envelope
  // (error is set once per errored turn, so retryAfterMs is stable per mount).
  // The effect then only ever calls setState inside the interval callback —
  // not synchronously in the effect body — to satisfy the repo's
  // react-hooks/set-state-in-effect lint (see share-dialog.tsx note).
  const [deadline] = useState(() =>
    retryAfterMs && retryAfterMs > 0 ? Date.now() + retryAfterMs : 0,
  );
  const secondsFromDeadline = () =>
    deadline > 0 ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0;
  const [secondsLeft, setSecondsLeft] = useState(secondsFromDeadline);
  // Announce the wait once when it starts and once when Retry is available.
  // The visible count still ticks every second; putting that tick in the live
  // region would speak every remaining second (UI-STATE-3).
  const [retryAnnouncement, setRetryAnnouncement] = useState(() => {
    const initial = secondsFromDeadline();
    return initial > 0 ? `Try again in ${initial} seconds` : "";
  });

  useEffect(() => {
    if (deadline <= 0) return;
    const id = window.setInterval(() => {
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(next);
      if (next <= 0) {
        window.clearInterval(id);
        setRetryAnnouncement("Retry available");
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [deadline]);

  const retryDisabled = secondsLeft > 0;
  const extraActions = error?.actions ?? [];

  const handleAction = (action: ErrorActionPayload): void => {
    switch (action.kind) {
      case "retry":
        if (!retryDisabled) onRetry?.();
        break;
      case "open_settings":
        onOpenSettings?.();
        break;
      case "dismiss":
        onDismissError?.();
        break;
      default: {
        const _exhaustive: never = action.kind;
        void _exhaustive;
      }
    }
  };

  // SAFETY_BLOCKED: surface the WHY (category + which input) in calm language
  // and offer a request-review action. Mapped from the error envelope's meta.
  const isSafetyBlocked = error?.code === "SAFETY_BLOCKED";
  // PROVIDER_UPSTREAM is a platform/provider-side failure, so offer a quiet
  // link to the public status page where the user can see if it's a known
  // incident. Calm, non-blocking — sits beside Retry.
  const isProviderError = error?.code === "PROVIDER_UPSTREAM";
  const safetyReasonCode = metaString(error?.meta, "reasonCode");
  const safetySource = metaString(error?.meta, "source");
  const [appealStatus, setAppealStatus] = useState<
    "idle" | "pending" | "done" | "error"
  >("idle");

  const requestReview = async (): Promise<void> => {
    if (appealStatus === "pending" || appealStatus === "done") return;
    setAppealStatus("pending");
    try {
      await postModerationAppeal({
        reasonCode: safetyReasonCode,
        source: safetySource,
      });
      setAppealStatus("done");
    } catch {
      setAppealStatus("error");
    }
  };

  return (
    <div className="space-y-2 pt-1" data-testid="assistant-error">
      <div className="flex flex-wrap items-center gap-2">
        <span
          role="status"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 ui-caption",
            isDestructive
              ? "border-destructive/30 bg-destructive/10 text-destructive-text"
              : "border-warning-foreground/20 bg-warning text-warning-foreground",
          )}
        >
          <AlertTriangle aria-hidden className="size-3.5" />
          <span>{title}</span>
        </span>
        {hasShortBody ? (
          <span className="ui-caption text-muted-foreground">{body}</span>
        ) : null}
        {onRetry ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (retryDisabled) return;
                onRetry();
              }}
              aria-disabled={retryDisabled}
              className="rounded-full px-4 [@media(hover:none)]:min-h-11 aria-disabled:pointer-events-none aria-disabled:opacity-50"
              data-testid="assistant-error-retry"
            >
              <RotateCcw aria-hidden />
              <span>Try Again</span>
            </Button>
            {retryDisabled ? (
              <span
                aria-hidden
                className="ui-caption text-muted-foreground tabular-nums"
                data-testid="assistant-retry-countdown"
              >
                Try again in {secondsLeft}s
              </span>
            ) : null}
            {retryAnnouncement ? (
              <span
                className="sr-only"
                role="status"
                aria-live="polite"
                data-testid="assistant-retry-countdown-live"
              >
                {retryAnnouncement}
              </span>
            ) : null}
          </>
        ) : null}
        {extraActions.map((action, index) => {
          if (action.kind === "retry" && onRetry) return null;
          return (
            <Button
              key={`${action.kind}-${action.label}-${index}`}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleAction(action)}
              className="rounded-full px-4 [@media(hover:none)]:min-h-11"
              data-testid={`assistant-error-action-${action.kind}`}
            >
              <span>{action.label}</span>
            </Button>
          );
        })}
        {isProviderError ? (
          <Button
            nativeButton={false}
            render={<Link href="/status" />}
            variant="ghost"
            size="sm"
            className="rounded-full px-4 [@media(hover:none)]:min-h-11"
            data-testid="assistant-error-status"
          >
            <Activity aria-hidden />
            <span>Check Status</span>
          </Button>
        ) : null}
      </div>
      {isSafetyBlocked ? (
        <div
          className="space-y-2 rounded-xl border border-warning-foreground/20 bg-warning px-3 py-2"
          data-testid="safety-blocked-detail"
        >
          <p className="ui-body leading-snug text-warning-foreground">
            We couldn&apos;t send this because {safetySourceLabel(safetySource)}{" "}
            {safetyReasonLabel(safetyReasonCode)}. You can edit and try again, or
            ask us to review this decision.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {appealStatus === "done" ? (
              <p
                role="status"
                className="ui-caption text-muted-foreground"
                data-testid="safety-appeal-confirmation"
              >
                Thanks — we&apos;ll review this block.
              </p>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void requestReview()}
                disabled={appealStatus === "pending"}
                className="rounded-full px-4 [@media(hover:none)]:min-h-11"
                data-testid="safety-request-review"
              >
                {appealStatus === "pending" ? "Sending…" : "Request Review"}
              </Button>
            )}
            {appealStatus === "error" ? (
              <p role="alert" className="ui-body text-destructive-text">
                Couldn&apos;t send your request. Please try again.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      {hasLongBody ? (
        <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
          <CollapsibleTrigger
            render={
              <button
                type="button"
                className="ui-body text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {detailsOpen ? "Hide details" : "Details"}
              </button>
            }
          />
          <CollapsibleContent className="pt-2 ui-caption text-muted-foreground">
            {body}
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}
