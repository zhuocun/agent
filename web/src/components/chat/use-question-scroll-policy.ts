"use client";

// Current shipped policy: the thread follows the bottom until the reader
// scrolls away. A later flagged change can return "pin-question" and name
// the question to pin. Area B applies that in the list. MessageList keeps
// today's follow-bottom behaviour until that change lands.
export type QuestionScrollPolicy = "follow-bottom" | "pin-question";

export function useQuestionScrollPolicy(): {
  policy: QuestionScrollPolicy;
  pinnedQuestionId: string | null;
} {
  return { policy: "follow-bottom", pinnedQuestionId: null };
}
