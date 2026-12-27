"use client";

import {
  createContext,
  useContext,
  type ComponentProps,
  type ComponentType,
} from "react";

import type { AssistantMessage } from "@/components/chat/assistant-message";
import {
  AssistantMessageSlotted,
  assistantAnswerCurrents,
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
import type { AttributionRow } from "@/components/chat/attribution-row";
import type { FollowUpChips } from "@/components/chat/follow-up-chips";
import type { MarkdownRenderer } from "@/components/chat/lazy-markdown-renderer";
import type { MessageActions } from "@/components/chat/message-actions";
import type { ReasoningPanel } from "@/components/chat/reasoning-panel";
import type { SourcesPanel } from "@/components/chat/sources-panel";
import type { SubagentPanel } from "@/components/chat/subagent-panel";
import type { ToolGroupPanel } from "@/components/chat/tool-group-panel";
import type { ToolPartView } from "@/components/chat/tool-part";
import type { TypingIndicator } from "@/components/chat/typing-indicator";
import type { UngroundedMarker } from "@/components/chat/ungrounded-marker";
import type { WebSearchPanel } from "@/components/chat/web-search-panel";

type AnswerCurrents = {
  markdownRenderer: ComponentType<ComponentProps<typeof MarkdownRenderer>>;
  reasoningPanel: typeof ReasoningPanel;
  attributionRow: typeof AttributionRow;
  messageActions: typeof MessageActions;
  followUpChips: typeof FollowUpChips;
  ungroundedMarker: typeof UngroundedMarker;
  typingIndicator: typeof TypingIndicator;
  sourcesPanel: typeof SourcesPanel;
  subagentPanel: typeof SubagentPanel;
  toolGroupPanel: typeof ToolGroupPanel;
  toolPartView: typeof ToolPartView;
  webSearchPanel: typeof WebSearchPanel;
};

const AnswerCurrentsContext = createContext<AnswerCurrents | null>(null);

function MarkdownSlot(props: ComponentProps<typeof MarkdownRenderer>) {
  const currents = useContext(AnswerCurrentsContext);
  if (!currents) return <></>;
  return (
    <MarkdownRendererGlass current={currents.markdownRenderer} {...props} />
  );
}

function ReasoningSlot(props: ComponentProps<typeof ReasoningPanel>) {
  const currents = useContext(AnswerCurrentsContext);
  if (!currents) return <></>;
  return (
    <ReasoningPanelGlass current={currents.reasoningPanel} {...props} />
  );
}

function AttributionSlot(props: ComponentProps<typeof AttributionRow>) {
  const currents = useContext(AnswerCurrentsContext);
  if (!currents) return <></>;
  return (
    <AttributionRowGlass current={currents.attributionRow} {...props} />
  );
}

function ActionsSlot(props: ComponentProps<typeof MessageActions>) {
  const currents = useContext(AnswerCurrentsContext);
  if (!currents) return <></>;
  return (
    <MessageActionsGlass current={currents.messageActions} {...props} />
  );
}

function FollowUpSlot(
  props: ComponentProps<typeof FollowUpChips> & { askedOnly?: boolean },
) {
  const currents = useContext(AnswerCurrentsContext);
  if (!currents) return <></>;
  return (
    <FollowUpChipsGlass current={currents.followUpChips} {...props} />
  );
}

function UngroundedSlot() {
  const currents = useContext(AnswerCurrentsContext);
  if (!currents) return <></>;
  return <UngroundedMarkerGlass current={currents.ungroundedMarker} />;
}

function TypingSlot() {
  const currents = useContext(AnswerCurrentsContext);
  if (!currents) return <></>;
  return <TypingIndicatorGlass current={currents.typingIndicator} />;
}

export function AssistantMessageGlass({
  current: Current,
  currents = assistantAnswerCurrents,
  ...props
}: ComponentProps<typeof AssistantMessage> & {
  current: ComponentType<ComponentProps<typeof AssistantMessage>>;
  currents?: AnswerCurrents;
}) {
  void Current;
  return (
    <AnswerCurrentsContext.Provider value={currents}>
      <ResearchAnswerPartsProvider
        value={{
          sourcesPanel: currents.sourcesPanel,
          subagentPanel: currents.subagentPanel,
          toolGroupPanel: currents.toolGroupPanel,
          toolPartView: currents.toolPartView,
          webSearchPanel: currents.webSearchPanel,
        }}
      >
        <span hidden data-glass-mount="assistant-message-glass" />
        <AssistantMessageSlotted
          {...props}
          requireSearchRanForUngrounded
          MarkdownRendererComponent={MarkdownSlot}
          ReasoningPanelComponent={ReasoningSlot}
          AttributionRowComponent={AttributionSlot}
          MessageActionsComponent={ActionsSlot}
          FollowUpChipsComponent={FollowUpSlot}
          UngroundedMarkerComponent={UngroundedSlot}
          TypingIndicatorComponent={TypingSlot}
          WebSearchPanelComponent={ResearchAnswerParts.WebSearchPanel}
          ToolGroupPanelComponent={ResearchAnswerParts.ToolGroupPanel}
          ToolPartViewComponent={ResearchAnswerParts.ToolPartView}
          SourcesPanelComponent={ResearchAnswerParts.SourcesPanel}
          SubagentPanelComponent={ResearchAnswerParts.SubagentPanel}
        />
      </ResearchAnswerPartsProvider>
    </AnswerCurrentsContext.Provider>
  );
}
