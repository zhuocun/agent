import type { ReactNode } from "react";

import {
  shouldShowSourcesInMainPanel,
  type buildSubagentRoleById,
} from "@/lib/agentic-layout";
import type { MessagePart } from "@/lib/types";
import type { ToolGroup, WebSearchGroup } from "@/lib/tool-groups";

// The design puts an answer's sources after its text and partial note. The
// stored parts can list them earlier, as a research run does.
export function answerThenSources(
  parts: readonly (MessagePart | ToolGroup | WebSearchGroup)[],
  rows: ReactNode[],
  note: ReactNode,
  roles: ReturnType<typeof buildSubagentRoleById>,
): ReactNode[] {
  const isSources = (index: number): boolean => {
    const part = parts[index];
    return (
      part?.type === "sources" && shouldShowSourcesInMainPanel(part, roles)
    );
  };
  return [
    ...rows.filter((_, index) => !isSources(index)),
    note,
    ...rows.filter((_, index) => isSources(index)),
  ];
}
