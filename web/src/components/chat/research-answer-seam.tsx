"use client";

import { SourcesPanelGlass } from "@/components/chat/sources-panel-glass";
import { SubagentPanelGlass } from "@/components/chat/subagent-panel-glass";
import { ToolGroupPanelGlass } from "@/components/chat/tool-group-panel-glass";
import { ToolPartViewGlass } from "@/components/chat/tool-part-glass";
import { WebSearchPanelGlass } from "@/components/chat/web-search-panel-glass";

// Area D owns this seam. The glass answer imports it so D can replace tools
// and sources without editing B2's answer file.
export const ResearchAnswerParts = {
  SourcesPanel: SourcesPanelGlass,
  SubagentPanel: SubagentPanelGlass,
  ToolGroupPanel: ToolGroupPanelGlass,
  ToolPartView: ToolPartViewGlass,
  WebSearchPanel: WebSearchPanelGlass,
};
