import type { LocalChatMessage } from "@/components/chat/chat-thread-types";
import type { ContinueTurnTools } from "@/components/chat/use-continue-turn";
import { publishGlassAreas } from "@/components/chat/glass-areas-glass";

void publishGlassAreas();

export type { ContinueTurnTools };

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

export function resolveGlassContinueTurnTools(args: {
  composer: ContinueTurnTools;
  stoppedAnswer?: LocalChatMessage;
}): ContinueTurnTools {
  if (args.stoppedAnswer) {
    return toolsFromStoppedAnswer(args.stoppedAnswer);
  }
  return args.composer;
}

export function pinSpacerPx(scroller: HTMLElement): number {
  return scroller.clientHeight;
}

export function scrollPinnedQuestion(
  scroller: HTMLElement,
  pinnedQuestionId: string | null,
): void {
  if (!pinnedQuestionId) return;
  const row = scroller.querySelector<HTMLElement>(
    `[data-message-id="${CSS.escape(pinnedQuestionId)}"]`,
  );
  if (!row) return;
  const rowTop = row.getBoundingClientRect().top;
  const scrollerTop = scroller.getBoundingClientRect().top;
  scroller.scrollTop += rowTop - scrollerTop;
}
