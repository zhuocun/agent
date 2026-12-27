"use client";

import { useMemo, useRef, type RefObject } from "react";
import { AlertTriangle } from "lucide-react";

import { MarkdownRenderer } from "@/components/chat/lazy-markdown-renderer";
import { ReasoningPanel } from "@/components/chat/reasoning-panel";
import {
  SourcesPanelGlass,
  type SourcesPanelHandle,
} from "@/components/chat/sources-panel-glass";
import { SubagentPanelGlass } from "@/components/chat/subagent-panel-glass";
import { ToolGroupPanelGlass } from "@/components/chat/tool-group-panel-glass";
import { ToolPartViewGlass } from "@/components/chat/tool-part-glass";
import { WebSearchPanelGlass } from "@/components/chat/web-search-panel-glass";
import { UngroundedMarker } from "@/components/chat/ungrounded-marker";
import {
  buildAgenticPanelLayout,
  buildSubagentRoleById,
  buildSubagentSectionsFromParts,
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
import type { MessagePart } from "@/lib/types";
import { EMPTY_REPLY_FALLBACK_COPY } from "@/lib/empty-reply";

export function AgenticAssistantPartsGlass({
  parts,
  sourcesPanelRef,
  answerTestId = "assistant-answer",
  showEmptyFallback = false,
  status,
}: {
  parts: readonly MessagePart[];
  sourcesPanelRef: RefObject<SourcesPanelHandle | null>;
  sourceItems?: Extract<MessagePart, { type: "sources" }>["items"];
  answerTestId?: string;
  showEmptyFallback?: boolean;
  status?: string | null;
}) {
  const layout = buildAgenticPanelLayout(parts);
  const {
    renderedParts,
    firstSubagentIdx,
    nestInPanel,
    webSearchLayout,
    toolLayout,
  } = layout;
  const subagentSections = buildSubagentSectionsFromParts(parts);
  const runCost = deriveRunCostFromParts(parts);
  const partialSummary = deriveAgenticRunSummary(parts, null, status);
  const subagentRoleById = useMemo(() => buildSubagentRoleById(parts), [parts]);
  const { effectiveAnswerText } = useMemo(
    () => resolveMainBubbleText(parts),
    [parts],
  );
  const showEmptyReplyFallback =
    showEmptyFallback &&
    hasToolOrSubagentActivity(parts) &&
    !effectiveAnswerText.trim();

  return (
    <>
      {renderedParts.map((part, idx) => {
        if (part.type === "web_search_group") {
          if (isNestedWebSearchGroup(part, nestInPanel)) return null;
          return <WebSearchPanelGlass key={idx} group={part} />;
        }
        if (part.type === "tool_group") {
          if (isNestedToolGroup(part, nestInPanel)) return null;
          return <ToolGroupPanelGlass key={idx} group={part} />;
        }
        if (part.type === "subagent") {
          return idx === firstSubagentIdx ? (
            <SubagentPanelGlass
              key={idx}
              sections={subagentSections}
              runCost={runCost}
              panelWebSearchGroups={webSearchLayout.panelLevel}
              webSearchBySubagentId={webSearchLayout.bySubagentId}
              panelToolGroups={toolLayout.panelLevel}
              toolGroupsBySubagentId={toolLayout.bySubagentId}
              panelLiveToolParts={toolLayout.panelLevelLiveToolParts}
              liveToolPartsBySubagentId={toolLayout.liveToolPartsBySubagentId}
            />
          ) : null;
        }
        if (part.type === "reasoning") {
          if (part.subagentId) return null;
          return (
            <ReasoningPanel
              key={idx}
              text={part.text}
              durationSec={part.durationSec}
              isStreaming={false}
            />
          );
        }
        if (part.type === "text") {
          if (
            part.subagentId != null &&
            !shouldRenderTextInMainBubble(part, subagentRoleById)
          ) {
            return null;
          }
          const textSources = resolveSourcesForTextPart(parts, part);
          return part.text ? (
            <div key={idx} data-testid={answerTestId}>
              <MarkdownRenderer
                sources={textSources}
                onCitationClick={(id) =>
                  sourcesPanelRef.current?.revealSource(id)
                }
              >
                {part.text}
              </MarkdownRenderer>
            </div>
          ) : null;
        }
        if (part.type === "status") {
          if (part.subagentId) return null;
          return null;
        }
        if (part.type === "sources") {
          if (!shouldShowSourcesInMainPanel(part, subagentRoleById)) {
            return null;
          }
          if (part.items.length === 0) {
            return part.requested ? <UngroundedMarker key={idx} /> : null;
          }
          return (
            <SourcesPanelGlass
              key={idx}
              ref={sourcesPanelRef}
              items={part.items}
            />
          );
        }
        if (part.type === "tool_call" || part.type === "tool_result") {
          if (toolLayout.nestedParts.has(part)) return null;
          return <ToolPartViewGlass key={idx} part={part} />;
        }
        if (part.type === "agentic_run_summary" || part.type === "attachment") {
          return null;
        }
        return null;
      })}
      {partialSummary ? (
        <div
          className="g-d-note t-sh"
          role="status"
          data-testid="partial-synthesis-warning"
        >
          <span className="org">
            <AlertTriangle aria-hidden size={20} />
          </span>
          <span>
            {partialSummary.budgetHalted
              ? "Partial answer. Stopped early to stay within the run budget."
              : partialSummary.failedWorkers > 0
                ? `Partial answer. ${partialSummary.failedWorkers} worker${
                    partialSummary.failedWorkers === 1 ? "" : "s"
                  } failed.`
                : "Partial answer. Some research steps did not finish."}
          </span>
        </div>
      ) : null}
      {showEmptyReplyFallback ? (
        <p className="t-bd" data-testid="assistant-empty-fallback" style={{ color: "var(--label2)" }}>
          {EMPTY_REPLY_FALLBACK_COPY}
        </p>
      ) : null}
    </>
  );
}

export function useSourcesFromParts(parts: readonly MessagePart[]) {
  const sourcesPanelRef = useRef<SourcesPanelHandle>(null);
  const subagentRoleById = useMemo(() => buildSubagentRoleById(parts), [parts]);
  const sourceItems = useMemo(() => {
    const main = parts.find(
      (p): p is Extract<MessagePart, { type: "sources" }> =>
        p.type === "sources" && shouldShowSourcesInMainPanel(p, subagentRoleById),
    );
    if (main && main.items.length > 0) return main.items;
    return collectGlobalSourceItems(parts);
  }, [parts, subagentRoleById]);
  return { sourcesPanelRef, sourceItems };
}

export { AgenticAssistantPartsGlass as AgenticAssistantParts };
