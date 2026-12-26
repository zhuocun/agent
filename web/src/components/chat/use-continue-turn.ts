"use client";

import type { LocalChatMessage } from "@/components/chat/chat-thread-types";

// Tools and research mode that a Continue request will send. Today these
// values come from the composer. A later flagged change can fill them from
// the stopped answer instead, so Continue still resumes research after the
// composer tools have turned off.
export interface ContinueTurnTools {
  webSearch: boolean;
  jsonMode: boolean;
  deepResearch: boolean;
}

export function resolveContinueTurnTools(args: {
  composer: ContinueTurnTools;
  stoppedAnswer?: LocalChatMessage;
}): ContinueTurnTools {
  // Shipped Continue still follows the composer's live switches. The stopped
  // answer is accepted here so a later flagged change can reuse that answer's
  // mode and tools after the composer tools have turned off.
  void args.stoppedAnswer;
  return args.composer;
}
