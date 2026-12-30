"use client";

import { useMemo, type ComponentProps, Fragment, type ReactNode } from "react";

import { AgenticAssistantParts } from "@/components/chat/agentic-assistant-parts";
import { answerThenSources } from "@/components/chat/answer-order-glass";
import { SourcesPanelGlass } from "@/components/chat/sources-panel-glass";
import {
  ResearchPartialNote,
  SubagentPanelGlass,
} from "@/components/chat/subagent-panel-glass";
import { ToolGroupPanelGlass } from "@/components/chat/tool-group-panel-glass";
import {
  PlanGateNote,
  ToolPartViewGlass,
} from "@/components/chat/tool-part-glass";
import { WebSearchPanelGlass } from "@/components/chat/web-search-panel-glass";
import { MarkdownRenderer } from "@/components/chat/lazy-markdown-renderer";
import { ReasoningPanel } from "@/components/chat/reasoning-panel";
import { UngroundedMarker } from "@/components/chat/ungrounded-marker";
import {
  buildAgenticPanelLayout,
  buildSubagentRoleById,
  buildSubagentSectionsFromParts,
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
import { EMPTY_REPLY_FALLBACK_COPY } from "@/lib/empty-reply";
import { shouldShowUngroundedMarker } from "@/lib/ungrounded-marker";

import "@/styles/glass-area-d.css";

export function AgenticAssistantPartsGlass(
  props: ComponentProps<typeof AgenticAssistantParts> & {
    // Shown after the text and before its sources.
    note?: ReactNode;
  },
) {
  const {
    parts,
    sourcesPanelRef,
    answerTestId = "assistant-answer",
    showEmptyFallback = false,
    status,
    requireSearchRanForUngrounded = false,
  } = props;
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
      <span hidden data-glass-mount="agentic-assistant-parts-glass" />
      <PlanGateNote parts={parts} status={status} />
      {answerThenSources(renderedParts, renderedParts.map((part, idx) => {
        if (part.type === "web_search_group") {
          if (isNestedWebSearchGroup(part, nestInPanel)) return null;
          return (
            <WebSearchPanelGlass key={idx} group={part} />
          );
        }
        if (part.type === "tool_group") {
          if (isNestedToolGroup(part, nestInPanel)) return null;
          return (
            <ToolGroupPanelGlass key={idx} group={part} />
          );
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
            return shouldShowUngroundedMarker(
              part,
              parts,
              requireSearchRanForUngrounded === true,
            ) ? (
              <UngroundedMarker key={idx} />
            ) : null;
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
      }),
      <Fragment key="notes">
        <ResearchPartialNote
          summary={partialSummary}
          status={status}
          hasResearch={subagentSections.length > 0}
        />
        {props.note}
      </Fragment>,
      subagentRoleById)}
      {showEmptyReplyFallback ? (
        <p
          className="g-d-lead"
          data-testid="assistant-empty-fallback"
        >
          {EMPTY_REPLY_FALLBACK_COPY}
        </p>
      ) : null}
    </>
  );
}
