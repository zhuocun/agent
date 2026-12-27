"use client";

import { AssistantMessage } from "@/components/chat/assistant-message";
import { AttributionRowGlass } from "@/components/chat/attribution-row-glass";
import { FollowUpChipsGlass } from "@/components/chat/follow-up-chips-glass";
import { MarkdownRendererGlass } from "@/components/chat/markdown-renderer-glass";
import { MessageActionsGlass } from "@/components/chat/message-actions-glass";
import { ReasoningPanelGlass } from "@/components/chat/reasoning-panel-glass";
import { ResearchAnswerParts } from "@/components/chat/research-answer-seam";
import { TypingIndicatorGlass } from "@/components/chat/typing-indicator-glass";
import { UngroundedMarkerGlass } from "@/components/chat/ungrounded-marker-glass";
import type { ComponentProps } from "react";

export function AssistantMessageGlass(
  props: ComponentProps<typeof AssistantMessage>,
) {
  return (
    <>
      <span hidden data-glass-mount="assistant-message-glass" />
      <AssistantMessage
      {...props}
      requireSearchRanForUngrounded
      MarkdownRendererComponent={MarkdownRendererGlass}
      ReasoningPanelComponent={ReasoningPanelGlass}
      AttributionRowComponent={AttributionRowGlass}
      MessageActionsComponent={MessageActionsGlass}
      FollowUpChipsComponent={FollowUpChipsGlass}
      UngroundedMarkerComponent={UngroundedMarkerGlass}
      TypingIndicatorComponent={TypingIndicatorGlass}
      WebSearchPanelComponent={ResearchAnswerParts.WebSearchPanel}
      ToolGroupPanelComponent={ResearchAnswerParts.ToolGroupPanel}
      ToolPartViewComponent={ResearchAnswerParts.ToolPartView}
      SourcesPanelComponent={ResearchAnswerParts.SourcesPanel}
      SubagentPanelComponent={ResearchAnswerParts.SubagentPanel}
    />
    </>
  );
}
