"use client";

import type { LocalChatMessage } from "@/components/chat/chat-thread-types";

// Tools and research mode that a Continue request will send. Flag off still
// follows the composer. Flag on reuses the stopped answer's own tools.
export interface ContinueTurnTools {
  webSearch: boolean;
  jsonMode: boolean;
  deepResearch: boolean;
}

function partHasSubagent(part: LocalChatMessage["parts"][number]): boolean {
  return "subagentId" in part && part.subagentId != null;
}

export function toolsFromStoppedAnswer(
  answer: Pick<LocalChatMessage, "parts" | "attribution" | "turnTools">,
): ContinueTurnTools {
  if (answer.turnTools) return answer.turnTools;

  const webSearch = answer.parts.some(
    (part) =>
      part.type === "sources" ||
      (part.type === "status" && /search/i.test(part.label)),
  );
  const jsonMode =
    answer.attribution?.outputFormat === "json_object" ||
    answer.attribution?.outputFormat === "json_schema";
  const deepResearch = answer.parts.some(partHasSubagent);

  return { webSearch, jsonMode, deepResearch };
}

export function resolveContinueTurnTools(args: {
  composer: ContinueTurnTools;
  stoppedAnswer?: LocalChatMessage;
  reuseStoppedAnswer?: boolean;
}): ContinueTurnTools {
  if (args.reuseStoppedAnswer && args.stoppedAnswer) {
    return toolsFromStoppedAnswer(args.stoppedAnswer);
  }
  return args.composer;
}
