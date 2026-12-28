"use client";

import {
  createContext,
  forwardRef,
  useContext,
  type ComponentProps,
  type ReactNode,
} from "react";

import type { ResearchAnswerSlot } from "@/components/chat/assistant-message-slotted";
import {
  AnswerScopeContext,
  SourcesPanelGlass,
} from "@/components/chat/sources-panel-glass";
import {
  ResearchPartialNote,
  SubagentPanelGlass,
} from "@/components/chat/subagent-panel-glass";
import { ToolGroupPanelGlass } from "@/components/chat/tool-group-panel-glass";
import { ToolPartViewGlass } from "@/components/chat/tool-part-glass";
import { WebSearchPanelGlass } from "@/components/chat/web-search-panel-glass";
import type { SourcesPanel, SourcesPanelHandle } from "@/components/chat/sources-panel";
import type { SubagentPanel } from "@/components/chat/subagent-panel";
import type { ToolGroupPanel } from "@/components/chat/tool-group-panel";
import type { ToolPartView } from "@/components/chat/tool-part";
import type { WebSearchPanel } from "@/components/chat/web-search-panel";

type ResearchCurrents = {
  sourcesPanel: typeof SourcesPanel;
  subagentPanel: typeof SubagentPanel;
  toolGroupPanel: typeof ToolGroupPanel;
  toolPartView: typeof ToolPartView;
  webSearchPanel: typeof WebSearchPanel;
};

const ResearchCurrentsContext = createContext<ResearchCurrents | null>(null);

export function ResearchAnswerPartsProvider({
  value,
  children,
}: {
  value: ResearchCurrents;
  children: ReactNode;
}) {
  return (
    <ResearchCurrentsContext.Provider value={value}>
      {children}
    </ResearchCurrentsContext.Provider>
  );
}

const SourcesSlot = forwardRef<
  SourcesPanelHandle,
  ComponentProps<typeof SourcesPanel>
>(function SourcesSlot(props, ref) {
  const currents = useContext(ResearchCurrentsContext);
  if (!currents) return <></>;
  return (
    <SourcesPanelGlass current={currents.sourcesPanel} {...props} ref={ref} />
  );
});

function SubagentSlot(props: ComponentProps<typeof SubagentPanel>) {
  const currents = useContext(ResearchCurrentsContext);
  if (!currents) return <></>;
  return <SubagentPanelGlass current={currents.subagentPanel} {...props} />;
}

const researchAnswer: ResearchAnswerSlot = {
  Scope: ({ id, children }) => (
    <AnswerScopeContext.Provider value={id}>
      {children}
    </AnswerScopeContext.Provider>
  ),
  PartialNote: ResearchPartialNote,
};
SubagentSlot.researchAnswer = researchAnswer;

function ToolGroupSlot(props: ComponentProps<typeof ToolGroupPanel>) {
  const currents = useContext(ResearchCurrentsContext);
  if (!currents) return <></>;
  return <ToolGroupPanelGlass current={currents.toolGroupPanel} {...props} />;
}

function ToolPartSlot(props: ComponentProps<typeof ToolPartView>) {
  const currents = useContext(ResearchCurrentsContext);
  if (!currents) return <></>;
  return <ToolPartViewGlass current={currents.toolPartView} {...props} />;
}

function WebSearchSlot(props: ComponentProps<typeof WebSearchPanel>) {
  const currents = useContext(ResearchCurrentsContext);
  if (!currents) return <></>;
  return <WebSearchPanelGlass current={currents.webSearchPanel} {...props} />;
}

// Area D owns this seam. The glass answer imports it so D can replace tools
// and sources without editing B2's answer file.
export const ResearchAnswerParts = {
  SourcesPanel: SourcesSlot,
  SubagentPanel: SubagentSlot,
  ToolGroupPanel: ToolGroupSlot,
  ToolPartView: ToolPartSlot,
  WebSearchPanel: WebSearchSlot,
};
