"use client";

import { useCallback, useState } from "react";

// Flag off keeps the shipped follow-bottom policy. Flag on pins the named
// question to the top of the list. Area B applies that in MessageList.
export type QuestionScrollPolicy = "follow-bottom" | "pin-question";

export function useQuestionScrollPolicy(glass: boolean): {
  policy: QuestionScrollPolicy;
  pinnedQuestionId: string | null;
  pinQuestion: (id: string | null) => void;
} {
  const [pinnedQuestionId, setPinnedQuestionId] = useState<string | null>(null);

  const pinQuestion = useCallback((id: string | null) => {
    setPinnedQuestionId(id);
  }, []);

  if (!glass || !pinnedQuestionId) {
    return {
      policy: "follow-bottom",
      pinnedQuestionId: glass ? pinnedQuestionId : null,
      pinQuestion,
    };
  }

  return {
    policy: "pin-question",
    pinnedQuestionId,
    pinQuestion,
  };
}
